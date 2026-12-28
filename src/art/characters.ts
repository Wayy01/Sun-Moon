export const OUTFITS = ['Classic', 'Trailblazer', 'Wildflower', 'Starlight', 'Cloud Mage', 'Royal']

export interface HeroArt {
  kind: 'sun' | 'moon'
  /** Center of the feet, in world coordinates. */
  x: number
  y: number
  time: number
  vx: number
  vy: number
  facing: 1 | -1
  grounded: boolean
  outfit: number
  glide?: boolean
  celebrate?: boolean
  death?: number
  scale?: number
}

type Ctx = CanvasRenderingContext2D
type Paint = string | CanvasGradient
const TAU = Math.PI * 2
const sunInk = '#9f411d'
const moonInk = '#303572'
const goldInk = '#a65420'

// Cache the hand-drawn outlines independently of canvas size and hero pose.
const paths = new Map<string, Path2D>()
function shape(c: Ctx, d: string, fill: Paint | null, edge?: Paint, width = 1.5) {
  let path = paths.get(d)
  if (!path) {
    path = new Path2D(d)
    paths.set(d, path)
  }
  if (fill) {
    c.fillStyle = fill
    c.fill(path)
  }
  if (edge) {
    c.strokeStyle = edge
    c.lineWidth = width
    c.stroke(path)
  }
}

function oval(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: Paint,
  edge?: Paint,
  width = 1.5,
) {
  c.beginPath()
  c.ellipse(x, y, w, h, 0, 0, TAU)
  c.fillStyle = fill
  c.fill()
  if (edge) {
    c.lineWidth = width
    c.strokeStyle = edge
    c.stroke()
  }
}

function fade(g: CanvasGradient, colors: string[]) {
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
  return g
}

function wash(c: Ctx, from: number, to: number, ...colors: string[]) {
  return fade(c.createLinearGradient(0, from, 0, to), colors)
}

function glint(c: Ctx, x: number, y: number, size: number, color: string, edge?: string) {
  if (size < 0.2) return
  c.save()
  c.translate(x, y)
  c.scale(size, size)
  shape(c, 'M0 -1 Q.13 -.18 .83 0 Q.13 .18 0 1 Q-.13 .18 -.83 0 Q-.13 -.18 0 -1Z', color, edge, 0.18)
  c.restore()
}

function rays(c: Ctx, time: number) {
  // The rays breathe out of phase, with wider flames around the cheeks.
  c.save()
  c.rotate(Math.sin(time * 2.6) * 0.05)
  for (let i = 0; i < 9; i++) {
    c.save()
    const length = i === 4 || i === 5 ? 0.85 : 1
    c.scale(1, length + 0.037 * Math.sin(time * 4.1 + i * 1.87))
    shape(
      c,
      'M-9 -19 Q-5 -24 -2 -33 Q-.6 -36 1.7 -33 Q5 -24 9 -19Z',
      wash(c, -34, -19, '#fff88d', '#ffb51e', '#ff7218'),
      sunInk,
      1.9,
    )
    shape(c, 'M-6 -22 Q-2 -29 -.5 -32 L-2 -24Z', '#fffac0')
    c.restore()
    c.rotate(TAU / 9)
  }
  c.restore()
}

function sun(c: Ctx) {
  const ball = fade(c.createRadialGradient(-4, -6, 2, 0, -4, 28), [
    '#fffcab',
    '#fff583',
    '#ffdf46',
    '#ffaf20',
    '#ff7f27',
  ])
  oval(c, 0, 0, 24, 24, ball, '#be551b', 1.8)
  shape(c, 'M-21 -5 C-18 -20 -4 -26 11 -19 C-7 -23 -16 -13 -21 -5Z', '#fffbc1')
  oval(c, -11, -14, 2.7, 1.8, '#ffffe7')
  oval(c, -5.8, -16, 1.1, 1.2, '#ffffd1')
  shape(c, 'M-16 15 Q-2 25 14 17 Q-1 27 -16 15Z', '#ffc347')
}

function moon(c: Ctx, time: number) {
  const ball = fade(c.createRadialGradient(4, -3, 4, 3, -3, 26), [
    '#cdfaff',
    '#abedff',
    '#76beff',
    '#6389f2',
    '#5551b9',
  ])
  oval(c, 1, 0, 23.5, 23.5, ball, moonInk, 2)
  shape(c, 'M-4 -21 Q15 -24 22 -5 Q13 -19 -4 -18Z', '#b8edff')
  shape(
    c,
    'M1 -27 C-17 -25 -29 -11 -26 5 C-24 24 1 34 18 18 C10 20 -13 19 -14 0 Q-16 -19 1 -27Z',
    '#49419b88',
  )
  shape(
    c,
    'M3 -28 C-18 -30 -29 -13 -26 5 C-23 26 3 34 19 16 Q21 13 17 14 C-9 24 -25 -11 3 -25 Q6 -27 3 -28Z',
    wash(c, -28, 24, '#ffffff', '#fffce7', '#d8fdff', '#91ceff'),
    moonInk,
    1.9,
  )
  shape(c, 'M-23 2 Q-25 -22 0 -26 Q-21 -18 -23 2Z', '#ffffff')
  oval(c, -20.7, -4, 2.4, 2.9, '#afdafa')
  oval(c, -18.7, 2, 1.4, 1.5, '#a8d7ff')
  oval(c, -16.1, -10, 1.2, 1.4, '#c1e4fe')
  glint(c, 12, -15, 4.1 + 0.6 * Math.sin(time * 3), '#fffdee')
  glint(c, 5, -11, 1.9, '#fff')
  glint(c, 21, -22 + Math.sin(time * 3.2), 5, '#fff8ba', moonInk)
}

function face(c: Ctx, hero: HeroArt, time: number) {
  const warm = hero.kind === 'sun'
  const ink = warm ? '#472020' : '#172350'
  const blink = Math.min(1, Math.abs(((time + 1.15) % 3.91) - 3.75) * 14)
  const surprised = !!hero.death || (hero.vy > 520 && !hero.glide)
  c.save()
  c.translate(warm ? 1 : 4.8, 1 + Math.max(-2, Math.min(2, hero.vy * 0.005)))
  for (const side of [-1, 1]) {
    c.save()
    c.translate(side * (warm ? 8.7 : 7.8), 0)
    oval(c, side * 3.8, 5.9, 4, 2.3, warm ? '#ff6f50cc' : '#ff8bb9cf')
    oval(c, side * 3.4, 5.3, 1.7, 0.65, '#fff6e882')
    if (hero.celebrate || hero.death) {
      shape(c, hero.death ? 'M-2.6 -2.4L2.6 2.4M-2.6 2.4L2.6 -2.4' : 'M-3 1 Q0 -5 3 1', null, ink, 2.35)
    } else if (blink < 0.22) {
      shape(c, 'M-3 0 Q0 1 3 0', null, ink, 1.9)
    } else {
      c.scale(1, blink)
      oval(c, 0, 0, 3.25, 4.9, ink)
      oval(c, -0.8, -2.1, 1.28, 1.34, '#fff')
      oval(c, 0.55, 2.4, 1.5, 1.04, warm ? '#ba6550' : '#7f82da')
    }
    c.restore()
  }
  if (hero.celebrate || (!hero.grounded && hero.vy < -100 && !hero.death)) {
    shape(c, 'M-3.6 4 Q0 5 3.6 4 C3 11 -3 11 -3.6 4Z', ink, ink, 1.1)
    oval(c, 0, 7.2, 1.9, 1.1, '#ff9380')
  } else if (surprised) {
    oval(c, 0, 5.5, 2.1, 2.6, ink)
  } else {
    shape(c, 'M-3.2 4.4 C-2.2 7.8 2.2 7.8 3.2 4.4', null, ink, 2)
  }
  c.restore()
}

function wing(c: Ctx, side: number, time: number, warm: boolean) {
  c.save()
  c.translate(17 * side, 1)
  c.scale(side, 1)
  c.rotate(Math.sin(time * 8) * 0.14)
  shape(
    c,
    'M-6 6 Q3 -17 18 -15 Q29 -14 39 -24 Q39 -11 27 -6 L34 -7 Q30 3 19 3 L25 5 Q16 13 3 9Z',
    wash(c, -18, 10, '#fff', warm ? '#fff3a5' : '#b5f5ff', warm ? '#ffab43' : '#91a1fa'),
    warm ? '#e88d47' : '#6776c7',
  )
  shape(c, 'M3 2 Q10 -4 26 -6 M7 6 L18 3', null, '#fff8ef', 1.8)
  c.restore()
}

function paw(c: Ctx, warm: boolean, foot: boolean, x: number, y: number, angle: number) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  const edge = warm ? sunInk : moonInk
  if (foot) {
    shape(
      c,
      'M-5 -8 Q-1 -11 3 -7 L4 -3 C10 -2 9 4 6 5 L-4 5 Q-8 4 -6 -1Z',
      wash(c, -4, 5, ...(warm ? ['#ff9124', '#ffc630', '#fa752a'] : ['#587bdc', '#9cdeff', '#6c87f4'])),
      edge,
      1.9,
    )
    shape(c, 'M3 0 Q5 -.4 6 1', null, '#fff4c7', 1.3)
  } else {
    oval(
      c,
      0,
      0,
      5.1,
      7.1,
      warm ? wash(c, -7, 7, '#ffec4a', '#ff9e12') : wash(c, -7, 7, '#e1faff', '#698ef6'),
      edge,
      1.75,
    )
    oval(c, -0.5, -3, 1.7, 1.3, '#fffdddcd')
  }
  c.restore()
}

function accessory(c: Ctx, hero: HeroArt, time: number) {
  const warm = hero.kind === 'sun'
  const gold = wash(c, -40, -12, '#fffb9e', '#ffb735', '#ffe66a')
  const jewel = warm ? '#28e9cf' : '#ff7b9c'
  const ribbon = warm ? '#0c9196' : '#d3436b'
  const trim = warm ? '#204667' : '#70214d'

  switch (hero.outfit) {
    case 1:
      shape(c, 'M-20 13 Q1 23 20 13 C24 14 22 20 16 23 Q-1 30 -19 21 Q-24 17 -20 13Z', ribbon, trim, 1.7)
      shape(c, 'M-17 15 Q1 22 18 15', null, jewel, 2)
      oval(c, -14, 19, 5.5, 5.5, ribbon, trim)
      glint(c, -14, 19, 4.1, '#fff198')
      break
    case 2:
      for (let i = -2; i <= 2; i++) {
        c.save()
        c.rotate(i * 0.4 + 0.21)
        c.translate(0, -22)
        shape(
          c,
          'M0 0 Q0 -10 -10 -10 Q-10 -2 0 0 M-3 0 Q-10 -6 -13 -1 Q-10 3 -3 0',
          wash(c, -10, 2, '#ceff6d', '#2eaf61'),
          '#277155',
        )
        c.rotate(i * 0.75)
        const petals = i % 2 ? '#fffaf0' : warm ? '#ff8197' : '#a893ff'
        for (let petal = 0; petal < 5; petal++) {
          c.rotate(TAU / 5)
          oval(c, 0, -3.8, 2.9, 3.6, petals, warm ? '#b73b61' : '#48377d', 1)
        }
        oval(c, 0, 0, 2.7, 2.7, '#ffdf41', goldInk, 0.9)
        c.restore()
      }
      break
    case 3:
      c.save()
      c.rotate(-0.16 + 0.1 * Math.cos(time * 2.5))
      c.translate(0, -23)
      shape(c, 'M-28 -6 C-46 7 36 20 31 -3 C28 -19 -25 -14 -28 -6Z', null, '#744475', 3.5)
      shape(c, 'M-28 -6 C-46 7 36 20 31 -3 C28 -19 -25 -14 -28 -6Z', null, '#ffed85', 2)
      glint(c, -11, 6, 9.6, '#fff6cf', '#8355af')
      glint(c, -11, 6, 6, jewel)
      glint(c, 21 * Math.sin(time * 2), -10 - 2 * Math.cos(time * 2), 5, '#fff', '#6a69cf')
      c.restore()
      break
    case 4:
      c.save()
      c.rotate(0.13 + 0.035 * Math.sin(time * 4))
      shape(
        c,
        'M-19 -20 Q-18 -28 -21 -36 L-32 -34 Q-15 -54 -1 -44 Q13 -32 18 -19Z',
        wash(c, -48, -18, '#a99aff', '#574297', '#373375'),
        '#36245f',
        1.9,
      )
      shape(c, 'M-18 -28 Q0 -24 11 -28 L17 -20 L-19 -18Z', ribbon, trim)
      shape(
        c,
        'M-31 -16 C-26 -26 24 -30 28 -18 Q26 -13 13 -14 Q-3 -20 -18 -13 Q-31 -8 -31 -16Z',
        wash(c, -25, -11, '#9276ee', '#423583'),
        '#342258',
        1.9,
      )
      shape(c, 'M-29 -14 Q-3 -26 25 -17', null, '#ffce61', 1.6)
      glint(c, -9, -35, 5, '#ffea90')
      glint(c, -32, -33, 6.1, '#ffe879', goldInk)
      oval(c, 2, -24, 4, 4, jewel, '#fcc04a', 1.8)
      c.restore()
      break
    case 5:
      c.save()
      c.rotate(-0.12)
      shape(
        c,
        'M-14 -18 L-20 -36 L-7 -29 L0 -42 L8 -29 L20 -36 L14 -18 Q0 -22 -14 -18Z',
        gold,
        goldInk,
        2,
      )
      shape(c, 'M-14 -18 Q0 -23 14 -18 L15 -14 Q0 -19 -15 -14Z', '#fff19a', goldInk)
      for (const i of [-1, 0, 1]) oval(c, i * 20, i ? -36 : -42, 2.65, 2.65, '#fff1a1', goldInk)
      shape(c, 'M0 -34 L4 -29 L0 -24 L-4 -29Z', jewel, trim, 1.3)
      glint(c, -1, -30, 2, '#fff')
      c.restore()
      break
  }
}

function sparkles(c: Ctx, warm: boolean, time: number, death: number) {
  const count = death ? 9 : 3
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + time * 0.44
    const radius = death ? 23 + 38 * death : 37 + 4 * Math.sin(i + time * 3)
    const size = death ? 5 * (1 - death) : 1.1 + 2 * Math.sin(time * 3 + i * 2)
    glint(
      c,
      Math.cos(angle) * radius,
      Math.sin(angle) * radius * 0.8,
      size,
      warm ? '#fff581' : '#edffff',
      warm ? '#ed9e37' : '#739bfa',
    )
  }
}

/** All pose changes are cosmetic and evaluated from the simulation snapshot. */
export function drawHero(c: Ctx, hero: HeroArt) {
  const warm = hero.kind === 'sun'
  const time = hero.time + (warm ? 0 : 1.19)
  const speed = Math.min(1, Math.abs(hero.vx) / 290)
  const run = hero.grounded ? speed : 0
  const stride = Math.sin(time * 18)
  const breath = Math.sin(time * 3.8)
  const cheering = hero.celebrate ? Math.abs(Math.sin(time * 6)) : 0
  const death = Math.max(0, Math.min(1, hero.death ?? 0))
  const lift = (1 - run) * breath + run * Math.abs(Math.cos(time * 18)) * 3 + cheering * 8
  const stretch = hero.grounded ? (lift - run) * 0.017 : Math.min(0.09, Math.abs(hero.vy) / 7200)
  const scale = hero.scale ?? 1
  const center = -31 - lift
  const armsUp = hero.celebrate || (!hero.grounded && !hero.glide)

  c.save()
  c.translate(hero.x, hero.y)
  c.scale(hero.facing * scale, scale)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  if (hero.grounded) {
    oval(c, 0, -0.4, 23 - cheering * 5, 4.4, '#2112354a')
    oval(c, 0, -0.4, 15, 2.6, '#20133860')
  }
  c.translate(0, center)
  sparkles(c, warm, time, death)
  if (death) {
    c.globalAlpha *= 1 - death * death
    c.translate(0, -16 * Math.sin(death * Math.PI))
    c.rotate(death * 1.5)
    c.scale(1 - death ** 3, 1 - death ** 3)
  }
  const glow = fade(
    c.createRadialGradient(0, 0, 10, 0, 0, 51),
    warm ? ['#fffabd8c', '#ffdf5647', '#ffdc4f00'] : ['#dcfaff99', '#b9eaff4f', '#b4baff00'],
  )
  oval(c, 0, 0, 51, 51, glow)

  const tilt = 0.045 * breath + speed * 0.105
  if (warm) {
    c.save()
    c.rotate(tilt)
    c.scale(1 - stretch, 1 + stretch)
    rays(c, time)
    c.restore()
  }

  for (const side of [-1, 1]) {
    if (hero.glide) wing(c, side, time, warm)
    const step = side * stride * run
    const x = side * 9 + 5 * step
    const heel = Math.max(0, Math.cos(time * 18) * run * side)
    const y = hero.grounded ? -center - 5 - heel * 7 - cheering * 9 : 25 + side * speed
    paw(c, warm, true, x, y, hero.grounded ? -step * 0.4 + heel * 0.6 : -side * 0.45)
  }

  c.rotate(tilt)
  c.scale(1 - stretch, 1 + stretch)

  if (hero.outfit === 1) {
    c.save()
    c.translate(-16, 18)
    c.rotate(0.15 + speed * 0.48 + 0.16 * Math.sin(time * 9))
    shape(
      c,
      'M1 1 Q-6 -5 -15 -1 Q-20 1 -27 -2 L-23 5 L-28 10 Q-22 12 -15 7 Q-7 4 0 7Z',
      warm ? '#20c7b7' : '#ff6b8d',
      warm ? '#204667' : '#70214d',
      1.8,
    )
    c.restore()
  }
  const armY = armsUp ? -7 : hero.glide ? 0 : 12 + breath
  const reach = armsUp || hero.glide ? 28 : 23
  // Tuck each hand toward its shoulder on the backswing.
  const swing = stride * run
  paw(c, warm, false, reach - swing * 1.8, armY + swing * 5, armsUp ? 0.78 : -0.72)
  if (warm) sun(c)
  else moon(c, time)
  face(c, hero, time)
  accessory(c, hero, time)
  paw(
    c,
    warm,
    false,
    -reach + Math.abs(swing) * 3.8,
    armY - swing * 5,
    armsUp ? -0.78 : 0.72 + swing * 0.78,
  )
  c.restore()
}
