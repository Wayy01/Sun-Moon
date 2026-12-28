import './style.css'
import { levels, worlds } from './levels'
import { Simulation } from './game/simulation'
import { STEP } from './game/types'
import type { Controls, GameEvent, Hero, Pair } from './game/types'
import { Progress } from './game/save'
import { Sound } from './game/sound'
import { Input } from './game/input'
import { code, invitation, Room } from './game/room'
import type { Message, Move, Status, Update } from './game/room'
import { Scene, preload } from './art/scene'
import { OUTFITS } from './art/characters'
import {
  $,
  bar,
  btn,
  clock,
  controls,
  dialog,
  html,
  icon,
  initIcons,
  levelTitle,
  mapView,
  name,
  number,
  outfitView,
  show,
  soundIcon,
  stars,
  thresholds,
  toast,
} from './ui/view'

const progress = new Progress()
const scene = new Scene($<HTMLCanvasElement>('#stage'))
const sound = new Sound()
sound.enabled = progress.sound
const mobile = matchMedia('(pointer: coarse), (max-width: 760px)')
let level = progress.current
let sim = new Simulation(levels[level])
let round = 0,
  started = false,
  loading = true,
  won = false,
  loadingId = 0
let room: Room | undefined
let partnerPaused = false,
  hadPartner = false,
  absenceTimer = 0
let otherOutfit = 0,
  dressing: Hero = 'sun'
let latest: Update | undefined
let menu = ''
let events: GameEvent[] = []
let remote: Controls = {},
  queue: Move[] = []
let sent = 0,
  ack = 0,
  lastKeys = '',
  lastMove = 0
let pending: (Move & { time: number })[] = []
let lastFrame = 0,
  accumulator = 0,
  sinceSync = 0
let count = -1,
  seconds = -1,
  status = ''
const guest = () => room?.role === 'moon'
const connected = () => room?.status === 'connected'
const frozen = () =>
  loading || !!menu || partnerPaused || (!!room && !connected() && (guest() || hadPartner))
const input = new Input($('#pad'), () => !frozen() && !won)
const local = () => room?.role || input.focus
const outfits = (): Pair<number> =>
  room ? { ...progress.outfits, [guest() ? 'sun' : 'moon']: otherOutfit } : progress.outfits
const refresh = () => bar(local(), !!room, connected())
const clearInput = () => {
  input.release()
  remote = {}
  queue = []
  pending = []
  lastKeys = ''
}
function hud() {
  const s = sim.state,
    n = s.stars.filter(Boolean).length
  if (n !== count) {
    count = n
    html('#count', n + ' <em>/ 3</em>')
  }
  if (seconds !== Math.floor(s.time)) {
    seconds = Math.floor(s.time)
    $('time').textContent = clock(seconds)
  }
  if (status !== s.phase) {
    status = s.phase
    document.body.dataset.phase = status
  }
}
async function openLevel(index: number, serial = round + 1) {
  if (!levels[index]) return
  const id = ++loadingId
  loading = true
  won = false
  started = false
  clearInput()
  events = []
  ack = 0
  latest = undefined
  sim = new Simulation(levels[index])
  level = index
  round = serial
  levelTitle(index)
  $('#toast').classList.remove('visible')
  if (!guest()) {
    progress.current = level
    progress.store()
  }
  $('#loading').hidden = false
  try {
    await preload(sim.level.world)
  } catch {
    if (loadingId !== id) return
    html('#loading', '<button class="gold" id="retry">Retry loading art</button>')
    $('#retry').onclick = () => void openLevel(index, serial)
    return
  }
  if (loadingId !== id) return
  scene.setLevel(sim.level)
  hud()
  loading = false
  $('#loading').hidden = true
  if (index > 0) toast(sim.level.hint, 5200)
  if (latest) receiveFrame(latest)
  sync()
}

function enter(next: string) {
  if (!menu) {
    clearInput()
    if (guest() && connected() && !won) room?.send({ kind: 'command', command: 'pause' })
  }
  menu = next
  sync()
}
function dismiss() {
  const prior = menu
  if (!prior) return
  dialog.close()
  if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
  menu = ''
  clearInput()
  if (guest() && connected()) room?.send({ kind: 'command', command: 'resume' })
  if (!guest()) sync()
  if (won && !menu && prior !== 'result' && prior !== 'finish') result()
}
function closeMenu() {
  if (menu === 'invite' && !connected() && (guest() || room?.status === 'occupied')) {
    leave()
    return
  }
  if (menu === 'result' || menu === 'finish' || menu === 'away') return
  dismiss()
}
function pause() {
  if (won || loading || (room && !connected() && (hadPartner || guest()))) return
  enter('pause')
  show(
    'Paused',
    `<p>${sim.level.hint}</p><div class="stack">
    ${btn('close', 'Resume', 'Play', true)}
    <div class="row">${btn('restart', 'Restart', 'RotateCcw')}${btn('map', 'Levels', 'Map')}</div>
    <div class="row">${btn('outfit', 'Outfits', 'Shirt')}${btn('help', 'How to play', 'CircleHelp')}</div>
    <div class="row">${btn('volume', sound.enabled ? 'Mute' : 'Sound on', sound.enabled ? 'Volume2' : 'VolumeX')}${btn('full', 'Full screen', 'Maximize')}</div>
    ${room ? btn('leave', 'Leave room', 'LogOut') : btn('invite', 'Invite a player', 'UserRoundPlus')}
    </div>`,
    number(level) + ' · ' + sim.level.name,
    true,
    'pause-view',
  )
}
function help() {
  enter('help')
  show(
    'How to play',
    `<p>Reach the glowing door together. Collect stars along the way to unlock outfits.</p>
    <div class="legend">${controls('sun')}${controls('moon')}</div>
    <p>Sun calls day. Moon calls night. Only solid bridges hold you up, so reach safe ground before switching.</p>
    ${mobile.matches ? '<p>Use the left and right buttons to move. Hold ↑ for a higher jump. Tap the sun or moon to change phase. ' + (!room ? 'Tap the hero name to swap characters when playing on one device.' : '') + '</p>' : ''}
    <div class="tip">${sim.level.hint}</div>${btn('close', 'Back to game', 'Play', true)}`,
    worlds[sim.level.world - 1].name,
  )
}
function map(w = sim.level.world - 1) {
  enter('map')
  mapView(w, level, progress.records, progress.unlocked, guest())
}
function outfit(who = local()) {
  enter('outfit')
  dressing = who
  outfitView(who, progress.outfits[who], progress.total, !!room)
}
function finish() {
  if (won) return
  won = true
  const score = sim.state.stars.filter(Boolean).length
  const before = progress.total
  progress.complete(level, score, sim.state.time)
  const earned = thresholds.findIndex((n) => n > before && n <= progress.total)
  reward = earned >= 0 ? OUTFITS[earned] + ' outfit unlocked!' : ''
  setTimeout(() => {
    if (won && !menu) result()
  }, 730)
}
let reward = ''
function result() {
  const last = level === levels.length - 1,
    worldEnd = level % 5 === 4,
    next = levels[level + 1]
  enter(last ? 'finish' : 'result')
  let text = last
    ? 'You brought the day and night home together.'
    : worldEnd
      ? worlds[next.world - 1].name + ' unlocked · ' + worlds[next.world - 1].description
      : ''
  show(
    last ? 'Together at last!' : 'Level complete!',
    `
    ${stars(sim.state.stars.filter(Boolean).length)}
    <p>${clock(sim.state.time)} &nbsp; · &nbsp; ${sim.state.deaths} falls &nbsp; · &nbsp; Best ${clock(progress.times[level])}</p>
    ${text ? '<p>' + text + '</p>' : ''}${reward ? '<p class="tip">' + reward + '</p>' : ''}
    <div class="stack">
    ${guest() ? '<p>Waiting for Sun to choose the next level…</p>' : last ? btn('map', 'Explore levels', 'Map', true) : btn('next', 'Next level', 'ChevronRight', true)}
    <div class="row">${btn('restart', 'Replay', 'RotateCcw')}${!guest() && !last ? btn('map', 'Levels', 'Map') : btn('outfit', 'Outfits', 'Shirt')}</div>
    ${room ? btn('leave', 'Leave room', 'LogOut') : ''}
    </div>`,
    number(level) + ' · ' + sim.level.name,
    false,
    'result',
  )
}
function choose(index: number) {
  if (guest()) {
    if (index === level) room?.send({ kind: 'command', command: 'restart' })
    return
  }
  won = false
  partnerPaused = false
  dismiss()
  void openLevel(index)
}
function command(action: string) {
  if (action === 'close') {
    closeMenu()
    return
  }
  if (action === 'restart') {
    choose(level)
    return
  }
  if (action === 'next') {
    choose(level + 1)
    return
  }
  if (action === 'map') {
    map()
    return
  }
  if (action === 'pause') {
    pause()
    return
  }
  if (action === 'help') {
    help()
    return
  }
  if (action === 'outfit') {
    outfit()
    return
  }
  if (action === 'invite') {
    invite()
    return
  }
  if (action === 'join') {
    if (room?.role === 'sun' && room.status === 'occupied') {
      const id = room.id
      room.close()
      history.replaceState(null, '', '#join=' + id)
      startRoom('moon', id)
    }
    room?.join()
    return
  }
  if (action === 'leave') {
    leave()
    return
  }
  if (action === 'copy' || action === 'share') {
    void share(action)
    return
  }
  if (action === 'volume') {
    progress.sound = !sound.enabled
    sound.toggle(progress.sound)
    progress.store()
    soundIcon(sound.enabled)
    if (menu === 'pause') pause()
    return
  }
  if (action === 'full') {
    const fs = document.fullscreenElement
    const request = fs ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
    if (request) request.catch(() => toast('Full screen is unavailable in this browser.'))
    else toast('Use Add to Home Screen for full screen on this device.')
    if (menu === 'pause') dismiss()
    return
  }
  const [group, v] = action.split('-'),
    n = Number(v)
  if (group === 'level' && n <= progress.unlocked && !guest()) choose(n)
  if (group === 'world') map(n)
  if (group === 'dress') outfit(v as Hero)
  if (group === 'wear' && thresholds[n] <= progress.total) {
    progress.outfits[dressing] = n
    progress.store()
    if (guest()) room?.send({ kind: 'outfit', outfit: n })
    outfit(dressing)
  }
}

let link = ''
async function updateLink() {
  if (!room || guest()) return
  const expected = room
  let base = location.origin + location.pathname
  if (['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)) {
    try {
      const lan = await fetch('/__lan').then((r) => r.json())
      if (lan) base = lan
    } catch {
      /* Direct localhost link remains usable on this device. */
    }
  }
  if (room !== expected || menu !== 'invite') return
  link = base + '#join=' + room.id
  $<HTMLInputElement>('#link').value = link
  const qr = await import('qrcode')
  const canvas = dialog.querySelector('canvas')
  if (canvas)
    await qr.toCanvas(canvas, link, {
      width: 150,
      margin: 2,
      color: { dark: '#151933', light: '#fffdf5' },
    })
}
async function share(action: string) {
  if (!link) return
  const field = $<HTMLInputElement>('#link')
  if (action === 'share' && navigator.share) {
    try {
      await navigator.share({ title: 'Sun & Moon', text: 'Join me as Moon!', url: link })
      return
    } catch {
      return
    }
  }
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(link)
    else {
      field.select()
      if (!document.execCommand('copy')) throw Error()
    }
    html('[data-action=copy]', icon('Check', 18) + 'Copied!')
  } catch {
    field.select()
    html('.notice', 'Select and copy the link above.')
  }
}
function invite() {
  enter('invite')
  if (!room) startRoom('sun', code())
  const here = connected()
  const status = room!.status
  if (status === 'invited' || status === 'occupied' || status === 'moved') {
    const transfer = status === 'occupied' && guest()
    const moved = status === 'moved'
    const title = moved ? 'Moon moved' : transfer ? 'Moon is playing elsewhere' : 'Play together'
    const detail = moved
      ? 'Moon is now connected in another tab or on another device.'
      : transfer
        ? 'You can move Moon here. The other tab will disconnect and the level will continue.'
        : 'Your partner plays as <strong class="sun">Sun</strong>. Join as <strong class="moon">Moon</strong> to play together.'
    show(
      title,
      `<p>${detail}</p><div class="stack">
        ${moved ? '' : btn('join', transfer ? 'Play here instead' : 'Join as Moon', 'Moon', true)}
        ${btn('leave', 'Play locally', 'LogOut')}</div>`,
      'Online co-op',
      false,
    )
    return
  }
  const info =
    status === 'offline' ? 'Reconnecting…' : guest() ? 'Connecting to Sun…' : 'Waiting for Moon…'
  const notice = guest()
    ? status === 'offline'
      ? 'Check that Sun still has the room open and that you have the latest link. We’ll keep trying.'
      : 'Keep the game open on both devices while you connect.'
    : location.hostname === 'localhost' || location.hostname === '127.0.0.1'
      ? 'On this local server, use the same Wi-Fi.'
      : 'Send the link or scan the code, then tap Join as Moon.'
  if (!here && !guest()) {
    show(
      'Invite a player',
      `<p>You play as <strong class="sun">Sun</strong>. Your partner joins as <strong class="moon">Moon</strong>.</p>
      <canvas class="qr" width="150" height="150"></canvas>
      <input id="link" readonly aria-label="Invitation link">
      <div class="row">${btn('copy', 'Copy link', 'Copy', true)}${typeof navigator.share === 'function' ? btn('share', 'Share', 'Share2') : ''}</div>
      <p class="notice">${notice}</p><div class="waiting">${info}</div><button class="cancel" data-action="leave">Cancel invite</button>`,
      'Online co-op',
      true,
      'invite-view',
    )
    void updateLink()
  } else {
    show(
      here ? 'Playing together' : info,
      `<p>${here ? 'You are ' + name(local()) + '. Sun and Moon are connected.' : notice}</p>
      <div class="stack">${here ? btn('close', 'Back to game', 'Play', true) : ''}${btn('leave', here ? 'Leave room' : 'Play locally', 'LogOut')}</div>`,
      'Online co-op',
      here,
    )
  }
}
function startRoom(role: Hero, id: string) {
  hadPartner = false
  otherOutfit = 0
  partnerPaused = false
  link = ''
  input.role = role
  room = new Room(role, id, connection, receive)
  refresh()
}
function leave() {
  clearTimeout(absenceTimer)
  room?.close()
  room = undefined
  input.role = undefined
  partnerPaused = false
  clearInput()
  dismiss()
  if (won && !menu) result()
  refresh()
}
function connection(state: Status) {
  clearTimeout(absenceTimer)
  refresh()
  if (state === 'connected') {
    hadPartner = true
    partnerPaused = false
    clearInput()
    if (menu === 'invite' || menu === 'away') dismiss()
    if (guest()) {
      room?.send({ kind: 'outfit', outfit: progress.outfits.moon })
      if (menu && !won) room?.send({ kind: 'command', command: 'pause' })
    } else {
      ack = 0
      sync()
    }
    toast('Connected · You are ' + name(local()), 2100)
  } else {
    clearInput()
    partnerPaused = false
    if (state === 'occupied' || state === 'moved') {
      hadPartner = false
      invite()
    } else if (hadPartner) {
      // A short lease renewal freezes both simulations without flashing a modal.
      const wait = () => {
        if (!room || connected()) return
        enter('away')
        show(
          'Reconnecting…',
          '<p>Your game is on hold until your partner returns.</p>' +
            btn('leave', 'Leave room', 'LogOut'),
          'Online co-op',
          false,
        )
      }
      absenceTimer = window.setTimeout(wait, 650)
    } else if (menu === 'invite' && (state !== 'waiting' || guest() || link === '')) invite()
    else if (state === 'waiting' && menu === 'invite' && dialog.querySelector('.waiting'))
      html('.waiting', 'Waiting for Moon…')
  }
}
function sync() {
  if (!connected() || guest() || loading) return
  room!.send({
    kind: 'snapshot',
    level,
    round,
    frame: sim.snapshot(),
    events,
    ack,
    paused: !!menu && !won,
    started,
    outfit: progress.outfits.sun,
  })
  events = []
  sinceSync = 0
}
function receive(m: Message) {
  if (!room) return
  if (m.kind === 'outfit' && OUTFITS[m.outfit]) otherOutfit = m.outfit
  if (guest()) {
    if (m.kind === 'snapshot' && levels[m.level]) {
      if (m.level !== level || round !== m.round) {
        won = false
        dismiss()
        void openLevel(m.level, m.round)
      }
      if (loading) latest = m
      else receiveFrame(m)
    }
    return
  }
  if (m.kind === 'move' && m.keys && queue.length < 32) queue.push(m)
  if (m.kind === 'command') {
    if (m.command === 'restart') {
      choose(level)
      return
    }
    const pause = m.command === 'pause'
    if (pause !== partnerPaused) {
      partnerPaused = pause
      clearInput()
    }
    sync()
  }
}
function receiveFrame(m: Update) {
  const prev = sim.state
  try {
    sim.restore(m.frame)
    if (!sim.state.players.moon || !sim.state.players.sun || sim.state.stars.length !== 3) throw Error()
  } catch {
    sim.state = prev
    return
  }
  if (OUTFITS[m.outfit]) otherOutfit = m.outfit
  if (partnerPaused !== m.paused) {
    partnerPaused = m.paused
    clearInput()
  }
  started = m.started
  pending = pending.filter((item) => item.n > m.ack)
  for (const event of m.events)
    if (event.hero !== 'moon' || !['jump', 'doubleJump', 'shift'].includes(event.type)) effect(event)
  if (sim.state.complete) {
    finish()
    return
  }
  // Predict one return trip of Moon motion. Replay unacknowledged changes
  // from the moment they would reach Sun, including the release of a short hop.
  if (!frozen() && (started || pending.length)) {
    const rtt = Math.min(room?.delay || 0, 220)
    const steps = Math.round(rtt / 1000 / STEP)
    const now = performance.now()
    let i = 0,
      keys = m.frame.held.moon
    for (let k = 0; k < steps; k++) {
      while (i < pending.length && pending[i].time <= now - (steps - k) * STEP * 1000)
        keys = pending[i++].keys
      sim.step({ moon: keys, sun: m.frame.held.sun })
    }
  }
  remote = m.frame.held.sun
  scene.correct(prev, sim.state)
}
function effect(event: GameEvent) {
  if (event.type === 'death' && level === 0 && sim.state.deaths === 1)
    toast('Hold jump for height. Wait on the grass before changing phase.', 3600)
  if (event.type === 'checkpoint') toast('Checkpoint saved', 1800)
  if (event.type === 'gate') toast('Door unlocked', 1600)
  scene.event(event)
  sound.event(event)
}
function step() {
  const buttons = input.read()
  const client = guest()
  let flush = false
  if (client) {
    const keys = buttons.moon,
      encoded = JSON.stringify(keys)
    if (encoded !== lastKeys || performance.now() - lastMove > 500) {
      lastMove = performance.now()
      lastKeys = encoded
      const m: Move = { kind: 'move', n: ++sent, keys }
      room!.send(m)
      pending.push({ ...m, time: performance.now() })
    }
    buttons.sun = remote
  } else if (room) {
    if (queue.length) {
      const first = queue.shift()!
      remote = first.keys
      ack = first.n
      flush = true
    }
    buttons.moon = remote
    const encoded = JSON.stringify(buttons.sun)
    if (lastKeys !== encoded) {
      lastKeys = encoded
      flush = true
    }
  }
  if (
    !started &&
    (Object.values(buttons.sun).some(Boolean) || Object.values(buttons.moon).some(Boolean))
  )
    started = true
  if (started) {
    const changes = sim.step(buttons)
    for (const event of changes) {
      if (!client || (event.hero === 'moon' && ['jump', 'doubleJump', 'shift'].includes(event.type)))
        effect(event)
      if (connected() && !client) events.push(event)
      if (event.type === 'complete' && !client) finish()
    }
    if (changes.length) flush = true
  }
  if (!client && connected() && flush) sync()
}

function animate(now: number) {
  const dt = Math.min(0.095, (now - lastFrame) / 1000)
  lastFrame = now
  if (!frozen() && !won) {
    accumulator += dt
    while (accumulator >= STEP) {
      step()
      accumulator -= STEP
    }
  } else accumulator = 0
  if (!guest() && connected() && (sinceSync += dt) > (frozen() || won || !started ? 0.5 : 1 / 15)) sync()
  if (!loading) {
    hud()
    const stage = $('#stage')
    if (stage.dataset.paused !== String(partnerPaused)) stage.dataset.paused = String(partnerPaused)
    document.body.classList.toggle('partner-paused', partnerPaused && !menu)
    scene.draw(sim.level, sim.state, dt, outfits(), local(), !!room, !started)
  }
  requestAnimationFrame(animate)
}

initIcons()
for (const id of ['map', 'pause', 'restart', 'volume', 'full', 'help', 'invite', 'outfit']) {
  $('#' + id).onclick = () => command(id)
}
for (const hero of ['sun', 'moon'] as const) {
  const selector = hero === 'sun' ? '.phase .day' : '.phase .night'
  $(selector).onclick = () => {
    if (room && room.role !== hero)
      toast('Only ' + name(hero) + ' can call ' + (hero === 'sun' ? 'day.' : 'night.'), 1800)
    else input.shift(hero)
  }
}
$('#switch').onclick = () => {
  if (room) return
  input.release()
  input.focus = input.focus === 'sun' ? 'moon' : 'sun'
  refresh()
}
$('#view').onclick = () => {
  scene.overview = !scene.overview
  html('#view', icon(scene.overview ? 'Minimize' : 'Fullscreen'))
}
document.addEventListener('fullscreenchange', () =>
  html('#full', icon(document.fullscreenElement ? 'Minimize' : 'Maximize')),
)
dialog.addEventListener('cancel', (e) => {
  e.preventDefault()
  closeMenu()
})
dialog.addEventListener('click', (e) => {
  const el = e.target as HTMLElement
  const target = el.closest<HTMLElement>('[data-action]')
  if (target) command(target.dataset.action!)
  if (el.id === 'link') (el as HTMLInputElement).select()
})
window.addEventListener('keydown', (e) => {
  sound.unlock()
  if (e.repeat || menu || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault()
    pause()
  }
  if (e.code === 'KeyR') command('restart')
  if (e.code === 'KeyF') command('full')
  if (e.code === 'KeyM') command('volume')
  if (e.code === 'KeyH') command('help')
})
window.addEventListener('pointerdown', () => sound.unlock())
window.addEventListener('blur', () => input.release())
document.addEventListener('visibilitychange', () => {
  input.release()
  if (document.hidden) {
    sound.suspend()
    if (!menu && (started || connected()) && !won) pause()
  } else sound.unlock()
})
refresh()
soundIcon(sound.enabled)
void openLevel(level)
const initial = invitation()
if (initial) {
  startRoom(initial.role, initial.id)
  invite()
}
requestAnimationFrame(animate)
