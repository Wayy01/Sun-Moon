import type { GameState, Level, Phase, Platform, Point, Spike } from '../game/types'
type C = CanvasRenderingContext2D
const tau = Math.PI * 2

function circle(c: C, x: number, y: number, r: number, fill: string) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = fill
  c.fill()
}
function panel(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | number[],
  color: string | CanvasGradient,
  edge?: string,
  width = 1.5,
) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fillStyle = color
  c.fill()
  if (edge) {
    c.strokeStyle = edge
    c.lineWidth = width
    c.stroke()
  }
}
export function halo(c: C, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = g
  c.fillRect(x - r, y - r, 2 * r, 2 * r)
}
export function glint(c: C, x: number, y: number, r: number, fill: string) {
  c.beginPath()
  c.moveTo(x, y - r)
  for (let i = 0; i < 4; i++) {
    const a = (i * tau) / 4
    c.quadraticCurveTo(x, y, x + r * Math.cos(a), y + r * Math.sin(a))
  }
  c.fillStyle = fill
  c.fill()
}
function icon(c: C, x: number, y: number, sun: boolean, color: string, scale = 1) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  if (sun) {
    circle(c, 0, 0, 5.2, color)
    c.strokeStyle = color
    c.lineWidth = 2
    c.lineCap = 'round'
    for (let i = 0; i < 8; i++) {
      c.rotate(tau / 8)
      c.beginPath()
      c.moveTo(0, -8)
      c.lineTo(0, -10)
      c.stroke()
    }
  } else {
    c.beginPath()
    c.moveTo(0, -9)
    c.bezierCurveTo(-14, -6, -10, 12, 2, 9)
    c.quadraticCurveTo(9, 8, 10, 1)
    c.bezierCurveTo(4, 7, -5, 0, 0, -9)
    c.fillStyle = color
    c.fill()
    glint(c, 5, -5, 5, color)
  }
  c.restore()
}

export function star(c: C, pt: Point, t: number) {
  const x = pt.x,
    y = pt.y + Math.sin(t * 2.6 + pt.x) * 4
  c.save()
  c.translate(x, y)
  halo(c, 0, 0, 42, '#fff47eba')
  c.rotate(0.08 * Math.sin(t * 2 + pt.x))
  c.lineJoin = 'round'
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i * tau) / 10,
      r = i % 2 ? 9.7 : 19
    c.lineTo(r * Math.sin(a), -r * Math.cos(a))
  }
  c.closePath()
  c.shadowColor = '#e98127'
  c.shadowBlur = 9
  c.strokeStyle = '#fff8cc'
  c.lineWidth = 7
  c.stroke()
  c.shadowBlur = 0
  const g = c.createLinearGradient(0, -14, 0, 18)
  g.addColorStop(0, '#fffda0')
  g.addColorStop(0.45, '#ffe72f')
  g.addColorStop(1, '#ff9c18')
  c.fillStyle = g
  c.fill()
  c.strokeStyle = '#e08b1b'
  c.lineWidth = 2.7
  c.stroke()
  c.fillStyle = '#fff9c8'
  c.beginPath()
  c.moveTo(-12, -4)
  c.lineTo(-3, -6)
  c.lineTo(0, -14)
  c.lineTo(1, -3)
  c.fill()
  glint(c, 20, -17, 5 + Math.sin(t * 3) * 2, '#fffdea')
  glint(c, -24, 10, 3 + Math.cos(t * 4) * 2, '#fffdea')
  c.restore()
}

export function track(c: C, p: Platform) {
  const m = p.motion!
  c.save()
  c.beginPath()
  const x = p.x + p.w / 2,
    y = p.y + p.h / 2
  c.moveTo(x, y)
  c.lineTo(x + m.dx, y + m.dy)
  c.setLineDash([4, 9])
  c.lineCap = 'round'
  c.lineWidth = 3
  c.strokeStyle = '#2933559e'
  c.stroke()
  for (const a of [0, 1]) {
    circle(c, x + a * m.dx, y + a * m.dy, 6, '#313663')
    circle(c, x + a * m.dx, y + a * m.dy, 3, '#fff8ce')
  }
  c.restore()
}

export function bridge(c: C, p: GameState['platforms'][number], t: number) {
  const { x, y, w, active } = p,
    sun = p.phase === 'day'
  c.save()
  c.translate(x, y)
  const edge = sun ? '#a3501c' : '#3d4a94',
    light = sun ? '#fff5ac' : '#ccfaff',
    mid = sun ? '#ffc144' : '#79c5ff'
  const gem = sun ? '#de7816' : '#5252b3'
  if (active) {
    c.shadowColor = mid
    c.shadowBlur = 19
    panel(c, 0, 1, w, 23, 8, edge, light, 2)
    c.shadowBlur = 0
    const g = c.createLinearGradient(0, 0, 0, 22)
    g.addColorStop(0, '#fffef2')
    g.addColorStop(0.26, light)
    g.addColorStop(0.32, mid)
    g.addColorStop(1, gem)
    panel(c, 1, 0, w - 2, 20, 6, g)
    for (const side of [0, w]) {
      c.save()
      c.translate(side, 0)
      if (side) c.scale(-1, 1)
      panel(c, 1, -1, 12, 23, 4, mid, edge)
      panel(c, 3, 0, 8, 5, 2, light)
      panel(c, 18, 11, w / 2 - 40, 2, 1, light)
      glint(c, 21, 12, 6, light)
      c.restore()
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * 0.327 + t * 0.52) % 1
      c.globalAlpha = Math.sin(a * Math.PI)
      glint(c, ((i * 0.719) % 1) * w, -a * 27, 3.6, light)
    }
    c.globalAlpha = 1
  } else {
    c.setLineDash([7, 7])
    c.lineCap = 'round'
    panel(c, 0, 1, w, 22, 7, sun ? '#ffbe414a' : '#6c77c359', sun ? '#ce7428' : '#5861aa', 3.6)
    panel(c, 0, 0, w, 22, 7, 'transparent', light, 2.2)
    c.setLineDash([])
  }
  circle(c, w / 2, 12, 17, edge)
  circle(c, w / 2, 12, 15.5, light)
  circle(c, w / 2, 12, 13.6, gem)
  icon(c, w / 2, 12, sun, light, 1.06)
  c.restore()
}

export function spikes(c: C, p: Spike, phase: Phase) {
  c.save()
  const on = !p.phase || p.phase === phase
  const n = Math.round(p.w / 18),
    d = p.w / n
  c.translate(p.x, p.y + p.h)
  if (!on) c.globalAlpha = 0.28
  const color = p.phase === 'day' ? '#ffc750' : p.phase ? '#99dcff' : '#ff5866'
  const g = c.createLinearGradient(0, -p.h, 0, 0)
  g.addColorStop(0, '#fffdf8')
  g.addColorStop(0.3, color)
  g.addColorStop(1, '#582348')
  c.fillStyle = g
  c.strokeStyle = '#501d3d'
  c.lineWidth = 2
  for (let i = 0; i < n; i++) {
    c.beginPath()
    c.moveTo(i * d, 0)
    c.lineTo((i + 0.5) * d, -p.h)
    c.lineTo((i + 1) * d, 0)
    c.closePath()
    c.fill()
    c.stroke()
  }
  c.globalAlpha = 1
  panel(c, -2, -5, p.w + 4, 10, 4, '#4d2747', color)
  if (p.phase) icon(c, p.w / 2, 0, p.phase === 'day', color, 0.8)
  c.restore()
}

export function puzzle(c: C, level: Level, s: GameState, t: number) {
  const checkpoint = level.checkpoint
  if (checkpoint) {
    const { x, y } = checkpoint
    const color = s.checkpoint ? '#7ffbf2' : '#f3be5f'
    panel(c, x - 4, y - 62, 8, 67, 2, '#5a4365', '#fde7b2')
    panel(c, x - 14, y - 9, 28, 12, 4, '#5a4365', color)
    circle(c, x, y - 62, 15, '#313455')
    circle(c, x, y - 62, 12, color)
    glint(c, x, y - 62, 11, s.checkpoint ? 'white' : '#88552a')
    if (s.checkpoint) halo(c, x, y - 62, 40, '#65fbf695')
  }
  for (const p of s.plates) {
    const col = p.hero === 'moon' ? '#96d5ff' : p.hero ? '#ffcc4f' : '#dbbcff'
    const y = p.y + (p.pressed ? 5 : 0)
    panel(c, p.x - p.w / 2, y - 9, p.w, 13, 4, p.pressed ? '#41b695' : '#554570', '#282046', 2)
    panel(c, p.x - p.w / 2 + 2, y - 9, p.w - 4, 5, 2, p.pressed ? '#6effdb' : col)
    circle(c, p.x, y - 16, 15, p.pressed ? '#197a76' : '#41335b')
    if (p.pressed) {
      halo(c, p.x, y, 36, '#6effdb66')
      c.beginPath()
      c.moveTo(p.x - 7, y - 16)
      c.lineTo(p.x - 2, y - 11)
      c.lineTo(p.x + 7, y - 21)
      c.lineWidth = 3
      c.strokeStyle = '#dcfff6'
      c.stroke()
    } else if (p.hero) icon(c, p.x, y - 16, p.hero === 'sun', col)
    else panel(c, p.x - 6, y - 22, 12, 12, 2, col)
  }
  for (const { x, y } of s.crates) {
    panel(c, x - 24, y - 48, 48, 48, 5, '#96532c', '#4d2940', 3)
    for (let i = 0; i < 4; i++) panel(c, x - 20, y - 44 + i * 10, 40, 9, 0, '#d68743')
    c.save()
    c.translate(x, y - 24)
    c.rotate(Math.PI / 4)
    panel(c, -3, -26, 6, 52, 1, '#ffd884', '#914424')
    c.restore()
    panel(c, x - 24, y - 48, 48, 48, 6, 'transparent', '#ffcd70', 4)
    for (const a of [-19, 19]) for (const b of [-19, 19]) circle(c, x + a, y - 24 + b, 2.3, '#552c45')
  }
  for (const g of s.gates)
    if (!g.open) {
      const x = level.exit.x,
        y = level.exit.y - 48
      panel(c, x - 42, y - 48, 84, 96, [40, 40, 3, 3], '#1c173fd9')
      for (let i = -2; i <= 2; i++)
        panel(c, x + 15 * i - 3, y - 41 + 4 * i * i, 6, 85 - 4 * i * i, 3, '#605982', '#e2b779')
      circle(c, x, y, 23, '#28214d')
      circle(c, x, y, 20, '#f7c56b')
      circle(c, x, y - 2, 6, '#453457')
      panel(c, x - 3, y - 2, 6, 13, 2, '#453457')
      g.requires.forEach((id, i) =>
        circle(
          c,
          x + (i - (g.requires.length - 1) / 2) * 16,
          y + 31,
          5,
          s.plates.find((p) => p.id === id)?.pressed ? '#66ffce' : '#c28961',
        ),
      )
    }
  if (s.players.moon.atExit || s.players.sun.atExit) {
    halo(c, level.exit.x, level.exit.y - 60, 90, '#53ffefa6')
    glint(c, level.exit.x, level.exit.y - 70, 10 + 3 * Math.sin(5 * t), '#faffff')
  }
}
