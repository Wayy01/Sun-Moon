import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  Check,
  Expand,
  Fullscreen,
  Grid2X2,
  LockKeyhole,
  Map,
  Maximize,
  Minimize,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Shirt,
  Star,
  Sun,
  UserRoundPlus,
  UsersRound,
  Volume2,
  VolumeX,
  X,
  LogOut,
  Wifi,
  type IconNode,
} from 'lucide'
import type { Hero } from '../game/types'
import { levels, worlds } from '../levels'
import { OUTFITS, drawHero } from '../art/characters'
const icons = {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  Check,
  Expand,
  Fullscreen,
  Grid2X2,
  LockKeyhole,
  Map,
  Maximize,
  Minimize,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Shirt,
  Star,
  Sun,
  UserRoundPlus,
  UsersRound,
  Volume2,
  VolumeX,
  X,
  LogOut,
  Wifi,
}
export const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
export const html = (selector: string, markup: string) => {
  $(selector).innerHTML = markup
}
export type Icon = keyof typeof icons
export function icon(name: Icon, sz = 20) {
  const paths = (icons[name] as IconNode)
    .map(
      ([tag, atts]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(atts)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('')
  return `<svg class="i${name}" viewBox="0 0 24 24" width="${sz}" height="${sz}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`
}
export function clock(s: number) {
  return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
}
export const number = (index: number) => levels[index].world + '–' + ((index % 5) + 1)
export const name = (hero: Hero) => (hero === 'sun' ? 'Sun' : 'Moon')
export const phase = (hero: Hero) => (hero === 'sun' ? 'Day' : 'Night')
export function initIcons() {
  for (const [selector, glyph] of Object.entries({
    '#restart': 'RotateCcw',
    '#pause': 'Pause',
    '#outfit': 'Shirt',
    '#help': 'CircleHelp',
    '#full': 'Maximize',
    '#view': 'Fullscreen',
    '#starIcon': 'Star',
    '#timerIcon': 'Clock3',
  }))
    html(selector, icon(glyph as Icon, selector === '#timerIcon' ? 17 : 21))
  html('.phase .day', icon('Sun', 22) + '<strong>Day</strong>')
  html('.phase .night', icon('Moon', 20) + '<strong>Night</strong>')
  for (const [move, glyph] of [
    ['left', 'ArrowLeft'],
    ['right', 'ArrowRight'],
    ['jump', 'ArrowUp'],
  ])
    html('[data-move=' + move + ']', icon(glyph as Icon, 30))
}
export function levelTitle(i: number) {
  html(
    '#map',
    icon('Map', 19) +
      `<span class="index">${number(i)}</span><b>·</b><span class="lname">${levels[i].name}</span>` +
      icon('ChevronDown', 16),
  )
}
export function soundIcon(enabled: boolean) {
  $('#volume').setAttribute('aria-label', enabled ? 'Mute sound' : 'Turn on sound')
  html('#volume', icon(enabled ? 'Volume2' : 'VolumeX'))
}
export function controls(hero: Hero, you = false) {
  const sun = hero === 'sun'
  const key = (n: number) => {
    const k = sun ? ['A', 'D', 'W', 'S'][n] : ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'][n]
    return `<kbd data-key="${sun ? 'Key' + k : k}">${sun ? k : icon(k as Icon, 16)}</kbd>`
  }
  return `<div class="keys ${hero}"><div class="who">${icon(name(hero), 24)}${name(hero)}${you ? ' <small>YOU</small>' : ''}</div>
    <div>${key(0)}${key(1)}<span>Move</span></div>
    <div>${key(2)}<span>Jump</span></div>
    <div>${key(3)}<span>${phase(hero)}</span></div></div>`
}
export function bar(focus: Hero, online: boolean, connected: boolean) {
  document.body.dataset.hero = focus
  document.body.classList.toggle('online', online)
  html(
    '#invite',
    connected
      ? icon('UsersRound', 18) + '<span>In room</span><i class="green"></i>'
      : icon('UserRoundPlus', 18) + '<span>' + (online ? 'Waiting' : 'Invite') + '</span>',
  )
  $('#invite').setAttribute('aria-label', online ? 'Room options' : 'Invite a player')
  html(
    '#keys',
    online
      ? controls(focus, true) +
          `<div class="friend">${connected ? '<i class="green"></i>' : '○'} ${name(focus === 'sun' ? 'moon' : 'sun')} ${connected ? 'connected' : 'away'}</div>`
      : controls('sun') + '<b class="line"></b>' + controls('moon'),
  )
  html('#switch', icon(name(focus), 18) + '<span>' + name(focus) + '</span>')
  html('[data-move=shift]', icon(name(focus), 28))
  $('[data-move=shift]').setAttribute('aria-label', 'Call ' + phase(focus))
}

export const dialog = $<HTMLDialogElement>('#modal')
export const btn = (action: string, label: string, glyph?: Icon, primary = false) =>
  `<button data-action="${action}" class="${primary ? 'gold' : 'soft'}">${glyph ? icon(glyph, 18) : ''}${label}</button>`
export const dismiss = `<button data-action="close" aria-label="Close" class="close tool">${icon('X')}</button>`
export function show(title: string, content: string, eyebrow = '', closable = true, additional = '') {
  dialog.className = additional
  dialog.innerHTML = `${closable ? dismiss : ''}${eyebrow ? '<p class="eyebrow">' + eyebrow + '</p>' : ''}<h2 id="title">${title}</h2>${content}`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
export function stars(n: number) {
  return (
    '<div class="stars">' +
    [1, 2, 3]
      .map((i) => '<i class="' + (i <= n ? 'filled' : '') + '">' + icon('Star', 23) + '</i>')
      .join('') +
    '</div>'
  )
}
export function mapView(
  world: number,
  idx: number,
  records: number[],
  unlocked: number,
  guest: boolean,
) {
  const list = levels
    .map((level, i) => {
      if (level.world !== world + 1) return ''
      return `<button class="level ${idx === i ? 'selected' : ''}" data-action="level-${i}" ${i > unlocked || guest ? 'disabled' : ''}>
    <span>${(i % 5) + 1}</span>${level.name}${i > unlocked ? icon('LockKeyhole', 17) : stars(records[i])}</button>`
    })
    .join('')
  const w = worlds[world]
  show(
    w.name,
    `<div class="atlas" style="background-image:url('/art/${['vale', 'ruins', 'peaks'][world]}.webp')">
    <button data-action="world-${(world + 2) % 3}" aria-label="Previous world">${icon('ChevronLeft')}</button>
    <button data-action="world-${(world + 1) % 3}" aria-label="Next world">${icon('ChevronRight')}</button>
    </div><p class="description"><strong>${w.ability}</strong> · ${w.description}</p>
    <div class="level-list">${list}</div>${guest ? '<p>Sun chooses the level for both players.</p>' : ''}`,
    'World ' + (world + 1) + ' of 3',
    true,
    'map-view',
  )
}
export const thresholds = [0, 3, 9, 18, 30, 45]
export function outfitView(who: Hero, own: number, total: number, online: boolean) {
  const items = OUTFITS.map(
    (
      title,
      i,
    ) => `<button class="costume ${own === i ? 'selected' : ''}" data-action="wear-${i}" ${total < thresholds[i] ? 'disabled' : ''}>
    <canvas width="178" height="176"></canvas><strong>${title}</strong>
    <small>${own === i ? 'Equipped' : total >= thresholds[i] ? 'Choose' : icon('LockKeyhole', 12) + thresholds[i] + ' stars'}</small></button>`,
  ).join('')
  show(
    'Outfits',
    `<div class="row choose">${online ? '<strong>' + name(who) + '</strong>' : btn('dress-sun', 'Sun', 'Sun', who === 'sun') + btn('dress-moon', 'Moon', 'Moon', who === 'moon')}</div>
    <div class="wardrobe">${items}</div>`,
    total + ' of 45 stars',
  )
  dialog.querySelectorAll('canvas').forEach((canvas, i) => {
    const c = canvas.getContext('2d')!
    c.scale(2, 2)
    drawHero(c, {
      x: 44,
      y: 81,
      kind: who,
      time: 0,
      vx: 0,
      vy: 0,
      facing: 1,
      outfit: i,
      grounded: true,
      scale: 0.83,
    })
  })
}
let toastTimer = 0
export function toast(message: string, duration = 2700) {
  const el = $('#toast')
  el.textContent = message
  el.classList.add('visible')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => el.classList.remove('visible'), duration)
}
