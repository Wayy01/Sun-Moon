import { drawHero } from './characters'
import { bridge, glint, halo, puzzle, spikes, star, track } from './objects'
import type { Level, GameState, Hero, Pair, Point, GameEvent } from '../game/types'

const themes = ['vale', 'ruins', 'peaks']
const pictures = new Map<string, HTMLImageElement>()
function pic(name: string) {
  if (!pictures.has(name)) {
    const img = new Image()
    img.src = '/art/' + name + '.webp'
    pictures.set(name, img)
  }
  return pictures.get(name)!
}
export function preload(world: number) {
  const bg = themes[world - 1]
  const assets = [bg, 'cliff', 'tree', 'portal', 'island', bg + 'night']
  return Promise.all(
    assets.map(async (name) => {
      const image = pic(name)
      try {
        await image.decode()
      } catch (error) {
        // A failed fetch must be retried with a fresh image after a network change.
        if (pictures.get(name) === image) pictures.delete(name)
        throw error
      }
    }),
  )
}

type Particle = Point & { vx: number; vy: number; life: number; color: string; size: number }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const zero = () => ({ x: 0, y: 0 })
const heroes: Hero[] = ['sun', 'moon']

// Bake immutable terrain just once per level and phase. This also keeps costly
// image filters and texture resampling out of the phone's animation loop.
function terrain(l: Level, night: boolean) {
  const tex = document.createElement('canvas')
  tex.width = 2160
  tex.height = 1500
  const c = tex.getContext('2d')!
  c.scale(1.5, 1.5)
  c.imageSmoothingQuality = 'high'
  if (l.world === 2) c.filter = 'hue-rotate(-48deg) saturate(1.35)'
  if (l.world === 3) c.filter = 'hue-rotate(100deg) saturate(.45) brightness(1.25)'
  for (const p of l.platforms) {
    if (p.phase || p.motion) continue
    const cliff = p.y + p.h >= 720
    const left = p.x === 0,
      right = p.x + p.w === 1440
    if (cliff && (left || right) && (l.id === 1 || (l.world < 3 && p.y > 315))) {
      c.save()
      if (right) {
        c.translate(1440, 0)
        c.scale(-1, 1)
      }
      const size = l.id === 1 && left ? 502 : right && l.id === 1 ? 313 : 268
      c.drawImage(
        pic('tree'),
        -size * (l.id === 1 && left ? 0.29 : 0.44),
        p.y - size * 0.65,
        size,
        size * 0.67,
      )
      c.restore()
    }
    if (cliff) {
      const w = Math.max(p.w * 1.055, left || right ? 395 : p.w)
      const x = left ? p.w - w * 0.972 : right ? p.x - w * 0.028 : p.x - 0.027 * p.w
      const h = Math.max(w * 1.02, (1020 - p.y) * 1.2)
      // Keep the depth of the walkable grass lip consistent on tall pillars.
      const image = pic('cliff'),
        src = image.height * 0.25,
        lip = w * 0.25
      c.drawImage(image, 0, 0, image.width, src, x, p.y - w * 0.116, w, lip)
      c.drawImage(
        image,
        0,
        src - 1,
        image.width,
        image.height - src + 1,
        x,
        p.y - w * 0.116 + lip - 1,
        w,
        h - lip + 1,
      )
    } else {
      const h = p.h * 2.02
      c.drawImage(pic('island'), p.x - 5, p.y - h * 0.308, p.w + 10, h)
    }
  }
  c.filter = 'none'
  if (night) {
    c.globalCompositeOperation = 'source-atop'
    c.fillStyle = '#131d59a3'
    c.fillRect(0, 0, 1440, 1000)
    c.globalCompositeOperation = 'source-over'
  }
  const { x, y } = l.exit
  c.drawImage(pic('portal'), x - 79, y - 168, 158, 177)
  return tex
}

export class Scene {
  private ctx: CanvasRenderingContext2D
  private terrain: HTMLCanvasElement[] = []
  private base = document.createElement('canvas')
  private cached = ''
  private mix = 0
  private pan = 0
  private centered = false
  private time = 0
  private elapsed = 0
  private particles: Particle[] = []
  private offsets = { sun: zero(), moon: zero() }
  overview = false
  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!
    const size = () => {
      const dpr = Math.min(2, devicePixelRatio, 2350 / Math.max(1, canvas.clientWidth))
      canvas.width = Math.round(canvas.clientWidth * dpr)
      canvas.height = Math.round(canvas.clientHeight * dpr)
      this.centered = false
    }
    new ResizeObserver(size).observe(canvas)
    size()
  }
  setLevel(l: Level) {
    this.cached = ''
    for (const tex of this.terrain) tex.width = 0
    this.terrain = [terrain(l, false), terrain(l, true)]
    this.particles = []
    this.mix = l.phase === 'night' ? 1 : 0
    this.elapsed = 0
    this.centered = false
    this.offsets = { sun: zero(), moon: zero() }
  }
  correct(before: GameState, after: GameState) {
    for (const h of heroes) {
      const a = before.players[h],
        b = after.players[h],
        d = this.offsets[h]
      const x = d.x + a.x - b.x,
        y = d.y + a.y - b.y
      this.offsets[h] = Math.hypot(x, y) < 98 ? { x, y } : zero()
    }
  }
  event(e: GameEvent) {
    const count = {
      star: 21,
      death: 25,
      jump: 6,
      land: 5,
      complete: 70,
      checkpoint: 28,
      doubleJump: 14,
      gate: 35,
      shift: 16,
      plate: 5,
      respawn: 8,
    }[e.type]
    for (let i = 0; i < count; i++) {
      const small = count < 10
      this.particles.push({
        x: e.x,
        y: e.y - 3,
        vx: (Math.random() - 0.5) * (small ? 90 : 240),
        vy: -Math.random() * (small ? 80 : 275),
        size: small ? 3 + Math.random() * 4 : 5 + Math.random() * 8,
        life: small ? 0.34 : 0.7 + Math.random() * 0.3,
        color: i % 2 ? '#fffde0' : e.hero === 'moon' ? '#8be5ff' : '#ffd454',
      })
    }
  }
  draw(
    l: Level,
    s: GameState,
    dt: number,
    outfits: Pair<number>,
    local: Hero,
    online: boolean,
    idle: boolean,
  ) {
    const c = this.ctx,
      { width: w, height: h } = this.canvas
    if (!w || !h || !this.terrain.length) return
    const t = (this.time += dt)
    if (!idle) this.elapsed += dt
    const portrait = w / h < 1.28 && matchMedia('(pointer:coarse), (max-width:760px)').matches
    const sx = portrait && !this.overview ? Math.min(h / 715, w / 700) : w / 1440
    const full = w / sx
    const landscape = matchMedia(
      '(pointer:coarse) and (orientation:landscape), (max-height:515px) and (max-width:920px)',
    ).matches
    const pad = landscape ? document.querySelector('#pad')!.getBoundingClientRect().top : 0
    const playable = pad
      ? ((pad - this.canvas.getBoundingClientRect().top) * h) / this.canvas.clientHeight - 4
      : h
    const sy = Math.min(h / 720, sx * 1.22, playable / 614)
    const space = h / sy - 720
    const top = Math.min(space * 0.59, playable / sy - 614)
    const follow = s.players[local]
    const target = clamp(follow.x - full * 0.5 + follow.facing * full * 0.11, 0, 1440 - full)
    if (this.centered) this.pan += (target - this.pan) * (1 - Math.exp(-dt * 7))
    else this.pan = target
    this.centered = true
    this.pan = clamp(this.pan, 0, 1440 - full)
    this.mix = clamp(this.mix + (s.phase === 'night' ? dt : -dt) * 2.8, 0, 1)
    const camera = Math.round(this.pan * sx)
    const key = [w, h, sx, sy, top, camera, this.mix].join(',')
    if (this.cached !== key) {
      if (this.base.width !== w) this.base.width = w
      if (this.base.height !== h) this.base.height = h
      const b = this.base.getContext('2d', { alpha: false })!
      const name = themes[l.world - 1]
      b.resetTransform()
      const bgW = portrait ? Math.max(w, h * 1.72) : w
      const skyX = (w - bgW) * (0.38 + this.pan / 3400)
      if (this.mix < 1) b.drawImage(pic(name), skyX, 0, bgW, h)
      if (this.mix > 0) {
        b.globalAlpha = this.mix
        b.drawImage(pic(name + 'night'), skyX, 0, bgW, h)
        b.globalAlpha = 1
      }
      b.setTransform(sx, 0, 0, sy, -camera, sy * top)
      l.platforms.forEach((p) => {
        if (p.motion) track(b, p)
      })
      const tex = (i: number) => {
        b.drawImage(this.terrain[i], 0, 0, 1440, 1000)
        if (h / sy - top > 1000)
          b.drawImage(this.terrain[i], 0, 1380, 2160, 120, 0, 999, 1440, h / sy - top - 999)
      }
      if (this.mix < 1) tex(0)
      if (this.mix > 0) {
        b.globalAlpha = this.mix
        tex(1)
        b.globalAlpha = 1
      }
      b.resetTransform()
      const edge = b.createLinearGradient(0, h * 0.79, 0, h)
      edge.addColorStop(0, '#10183500')
      edge.addColorStop(1, '#10183565')
      b.fillStyle = edge
      b.fillRect(0, 0, w, h)
      this.cached = key
    }
    c.resetTransform()
    c.drawImage(this.base, 0, 0)
    c.setTransform(sx, 0, 0, sy, -camera, sy * top)
    for (let i = 0; i < 53; i++) {
      const q = (t * 0.09 + i * 1.739) % 1
      const x = ((i * 303.655 + t * 8) % 1470) - 15
      const y = ((i * 577.52) % 680) - q * 46
      c.globalAlpha = Math.sin(q * Math.PI) * 0.85
      glint(c, x, y, 1.5 + (2.2 * (i % 4)) / 3, '#ffffdd')
    }
    c.globalAlpha = 1
    for (const p of s.platforms) if (p.phase) bridge(c, p, t)
    for (const p of l.spikes ?? []) spikes(c, p, s.phase)
    puzzle(c, l, s, t)
    l.stars.forEach((p, i) => {
      if (!s.stars[i]) star(c, p, t)
    })
    if (!s.gates.some((g) => !g.open)) {
      for (let i = 0; i < 11; i++) {
        const q = (i * 0.372 + t * 0.45) % 1
        c.globalAlpha = Math.sin(q * Math.PI)
        glint(c, l.exit.x + Math.sin(i * 56 + t) * 33, l.exit.y - 113 * q, 3 + (i % 6), '#e8ffff')
      }
      c.globalAlpha = 1
    }
    const { sun, moon } = s.players
    const gap = Math.abs(sun.x - moon.x)
    const push = Math.abs(sun.y - moon.y) < 45 ? Math.max(0, 43 - gap) * 0.49 : 0
    for (const kind of heroes) {
      const p = s.players[kind],
        off = this.offsets[kind]
      const fade = Math.exp(-dt * 19)
      off.x *= fade
      off.y *= fade
      const x = p.x + off.x + (sun.x <= moon.x === (kind === 'sun') ? -push : push)
      const y = p.y + off.y
      c.save()
      c.translate(x, y)
      c.scale(1, clamp(sx / sy, 0.87, 1.1))
      drawHero(c, {
        ...p,
        x: 0,
        y: 0,
        kind,
        glide: p.gliding,
        celebrate: s.complete,
        death: s.respawning > 0 ? 1 - s.respawning / 0.4 : 0,
        time: t,
        outfit: outfits[kind],
      })
      if (
        this.elapsed < 3.5 &&
        !s.complete &&
        (gap > 68 || (online && local === kind)) &&
        (!online || local === kind)
      ) {
        c.globalAlpha = clamp((3.5 - this.elapsed) * 2, 0, 1)
        c.fillStyle = kind === 'sun' ? '#61371b' : '#213262'
        c.textAlign = 'center'
        c.font = '1000 15px "Nunito Variable", sans-serif'
        const label = online ? 'YOU' : kind === 'sun' ? 'P1' : 'P2'
        const a = (outfits[kind] > 1 ? 101 : 87) + Math.sin(t * 3) * 2
        c.translate(0, -a)
        const width = online ? 50 : 34
        c.beginPath()
        c.roundRect(-width / 2, -14, width, 25, 9)
        c.fill()
        c.beginPath()
        c.moveTo(-6, 10)
        c.lineTo(6, 10)
        c.lineTo(0, 17)
        c.fill()
        c.fillStyle = kind === 'sun' ? '#ffeabe' : '#ceecff'
        c.fillText(label, 0, 4)
      }
      c.restore()
      if (x < this.pan - 18 || x > this.pan + full + 18) {
        const xx = clamp(x, this.pan + 31, this.pan + full - 31)
        const yy = clamp(y - 44, 65, 623)
        halo(c, xx, yy, 43, '#212043be')
        drawHero(c, { ...p, time: t, kind, x: xx, y: yy + 18, scale: 0.62, outfit: outfits[kind] })
        c.fillStyle = 'white'
        c.beginPath()
        const dir = x < xx ? -1 : 1
        c.moveTo(xx + dir * 19, yy - 8)
        c.lineTo(xx + dir * 28, yy)
        c.lineTo(xx + dir * 19, yy + 8)
        c.fill()
      }
    }
    this.particles = this.particles.filter((p) => {
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 435 * dt
      p.life -= dt
      if (p.life <= 0) return false
      c.globalAlpha = Math.min(1, p.life * 2.5)
      glint(c, p.x, p.y, p.size * p.life, p.color)
      return true
    })
    c.globalAlpha = 1
  }
}
