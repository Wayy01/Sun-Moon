import { describe, expect, it } from 'vitest'
import { Simulation } from '../src/game/simulation'
import type { Controls, Inputs, Level } from '../src/game/types'
import { CRATE_SIZE, HERO_H, HERO_W, STEP, WIDTH } from '../src/game/types'

const floor = { x: 0, y: 500, w: WIDTH, h: 220 }
const flat: Level = {
  id: 1,
  name: 'Test',
  world: 1,
  hint: '',
  platforms: [floor],
  spawn: { sun: { x: 150, y: 500 }, moon: { x: 50, y: 500 } },
  stars: [],
  exit: { x: 1390, y: 500 },
}

function game(options: Partial<Level> = {}) {
  return new Simulation({ ...flat, ...options })
}

function run(sim: Simulation, ticks: number, sun: Controls = {}, moon: Controls = {}) {
  return Array.from({ length: ticks }, () => sim.step({ sun, moon })).flat()
}

describe('movement', () => {
  it('reaches a predictable running jump and stops promptly on release', () => {
    const sim = game()
    const p = sim.state.players.sun
    run(sim, 20, { right: true })
    expect(p.vx).toBe(310)
    const start = p.x
    let high = p.y
    do {
      sim.step({ sun: { jump: true, right: true } })
      high = Math.min(high, p.y)
    } while (!p.grounded && sim.state.tick < 200)
    expect(p.grounded).toBe(true)
    expect(500 - high).toBeCloseTo(144.55, 0)
    expect(p.x - start).toBeCloseTo(240, 0)
    const end = p.x
    run(sim, 15)
    expect(p.x - end).toBeLessThan(15)
    expect(p.vx).toBe(0)
  })

  it('supports short hops and requires releasing jump between jumps', () => {
    const sim = game()
    const p = sim.state.players.sun
    run(sim, 1, { jump: true })
    run(sim, 20)
    expect(500 - p.y).toBeGreaterThan(30)
    expect(500 - p.y).toBeLessThan(40)
    run(sim, 30)
    const events = run(sim, 220, { jump: true })
    expect(events.map((e) => e.type)).toEqual(['jump', 'land'])
  })

  it('buffers a press before landing and executes once grounded', () => {
    const sim = game()
    const p = sim.state.players.sun
    Object.assign(p, { grounded: false, platform: -1, y: 470, vy: 500 })
    const events = run(sim, 12, { jump: true })
    expect(events.map((e) => e.type)).toEqual(['land', 'jump'])
    expect(p.vy).toBeLessThan(0)
  })

  it('allows coyote time after losing a platform and expires it', () => {
    for (const [ticks, canJump] of [
      [9, true],
      [16, false],
    ] as const) {
      const sim = game({ platforms: [{ ...floor, w: 200 }] })
      const p = sim.state.players.sun
      while (p.grounded && sim.state.tick < 60) sim.step({ sun: { right: true } })
      run(sim, ticks, { right: true })
      const events = sim.step({ sun: { right: true, jump: true } })
      expect(events.some((e) => e.type === 'jump')).toBe(canJump)
    }
  })

  it('blocks solid ceilings, walls and screen edges without tunneling', () => {
    const sim = game({
      platforms: [floor, { x: 125, y: 322, w: 100, h: 20 }, { x: 276, y: 0, w: 1, h: 500 }],
    })
    const { sun, moon } = sim.state.players
    run(sim, 26, { jump: true }, { left: true })
    expect(sun.y - HERO_H).toBeGreaterThanOrEqual(342)
    expect(sun.vy).toBeGreaterThan(0)
    run(sim, 90, { right: true }, { left: true })
    expect(sun.x + HERO_W / 2).toBe(276)
    expect(moon.x).toBe(HERO_W / 2)
  })

  it('avoids losing a jump to the last few pixels of a ceiling', () => {
    const sim = game({ platforms: [floor, { x: 165, y: 322, w: 100, h: 20 }] })
    const p = sim.state.players.sun
    run(sim, 47, { jump: true })
    expect(p.y).toBeLessThan(360)
    expect(p.x + HERO_W / 2).toBe(165)
  })

  it('passes through one-way bridges from below and catches feet on the way down', () => {
    const sim = game({ platforms: [floor, { x: 100, y: 400, w: 100, h: 2, oneWay: true }] })
    const p = sim.state.players.sun
    run(sim, 90, { jump: true })
    expect(p.y).toBe(400)
    expect(p.grounded).toBe(true)
    expect(p.platform).toBe(1)
  })

  it('unlocks glide only from world two and drops when released', () => {
    for (const world of [1, 2] as const) {
      const sim = game({ world })
      const p = sim.state.players.sun
      run(sim, 75, { jump: true })
      expect(p.gliding).toBe(world === 2)
      if (world === 2) expect(p.vy).toBe(125)
      else expect(p.vy).toBeGreaterThan(400)
      run(sim, 1)
      expect(p.gliding).toBe(false)
      expect(p.vy).toBeGreaterThan(125)
    }
  })

  it('unlocks one airborne jump in world three and refreshes on landing', () => {
    for (const world of [2, 3] as const) {
      const sim = game({ world })
      const p = sim.state.players.sun
      run(sim, 45, { jump: true })
      sim.step()
      expect(sim.step({ sun: { jump: true } }).some((e) => e.type === 'doubleJump')).toBe(world === 3)
      sim.step()
      expect(sim.step({ sun: { jump: true } }).some((e) => e.type === 'doubleJump')).toBe(false)
      run(sim, 150)
      expect(p.grounded).toBe(true)
      expect(p.doubleJumped).toBe(false)
    }
  })
})

describe('walking into a teammate', () => {
  it('stops at contact from either side without pushing the other hero off a ledge', () => {
    for (const fromLeft of [true, false]) {
      const sim = game({ platforms: [{ ...floor, x: 50, w: 100 }] })
      const { sun, moon } = sim.state.players
      const mover = fromLeft ? moon : sun
      const partner = fromLeft ? sun : moon
      const start = partner.x
      const keys = fromLeft ? { moon: { right: true } } : { sun: { left: true } }
      for (let i = 0; i < 180; i++) {
        const prev = mover.x
        sim.step(keys)
        expect(Math.abs(mover.x - prev)).toBeLessThanOrEqual(310 * STEP + 1e-6)
        expect(partner.x).toBe(start)
        expect(sun.x - moon.x).toBeGreaterThanOrEqual(HERO_W)
      }
      expect(sun.x - moon.x).toBeCloseTo(46)
      expect(mover.vx).toBeCloseTo(0)
      expect(sim.state.deaths).toBe(0)
    }
  })

  it('shares the last step evenly head-on and allows an immediate retreat', () => {
    const sim = game()
    const { sun, moon } = sim.state.players
    run(sim, 120, { left: true }, { right: true })
    expect(sun.x).toBeCloseTo(123)
    expect(moon.x).toBeCloseTo(77)
    run(sim, 1, { right: true }, { left: true })
    expect(sun.x).toBeGreaterThan(123)
    expect(moon.x).toBeLessThan(77)
  })

  it('lets a close follower run with the leader until both reach a wall', () => {
    const sim = game({ platforms: [floor, { x: 350, y: 400, w: 30, h: 100 }] })
    const { sun, moon } = sim.state.players
    run(sim, 60, {}, { right: true })
    run(sim, 30, { right: true }, { right: true })
    expect(sun.vx).toBeCloseTo(310)
    expect(moon.vx).toBeCloseTo(sun.vx)
    run(sim, 90, { right: true }, { right: true })
    expect(sun.x).toBe(350 - HERO_W / 2)
    expect(sun.x - moon.x).toBeCloseTo(46)
  })

  it('allows jumping over a partner from contact and walking back up on the opposite side', () => {
    const sim = game()
    const { sun, moon } = sim.state.players
    run(sim, 60, {}, { right: true })
    run(sim, 120, {}, { right: true, jump: true })
    expect(moon.grounded).toBe(true)
    expect(moon.x).toBeGreaterThan(sun.x)
    run(sim, 180, {}, { left: true })
    expect(sun.x).toBe(150)
    expect(moon.x - sun.x).toBeCloseTo(46)
  })

  it('does not eject overlapping players or trap one after landing together', () => {
    const sim = game({ spawn: { sun: { x: 150, y: 500 }, moon: { x: 150, y: 500 } } })
    const { sun, moon } = sim.state.players
    run(sim, 15)
    expect(sun.x).toBe(moon.x)
    run(sim, 1, { right: true })
    expect(sun.x).toBeGreaterThan(moon.x)
    expect(sun.x - moon.x).toBeLessThan(1)
    expect(moon.x).toBe(150)
  })
})

describe('phase changes and moving surfaces', () => {
  it('gives each player their own phase and buffers a switch during cooldown', () => {
    const sim = game()
    expect(sim.step({ sun: { shift: true } })).toEqual([])
    expect(sim.step({ moon: { shift: true } })[0]?.type).toBe('shift')
    expect(sim.state.phase).toBe('night')
    run(sim, 23, { shift: true }, { shift: true })
    expect(sim.state.phase).toBe('night')
    run(sim, 30, { shift: true }, { shift: true })
    expect(sim.state.phase).toBe('day')
    expect(sim.state.cooldown).toBe(0)
  })

  it('drops a rider immediately and catches a falling hero on a new phase bridge', () => {
    const sim = game({
      platforms: [
        { ...floor, phase: 'day' },
        { ...floor, y: 600, phase: 'night', oneWay: true },
      ],
    })
    const p = sim.state.players.sun
    sim.step({ moon: { shift: true } })
    expect(p.grounded).toBe(false)
    expect(sim.state.platforms.map((o) => o.active)).toEqual([false, true])
    run(sim, 45)
    expect(p.y).toBe(600)
    expect(p.grounded).toBe(true)
  })

  it('does not eject players inside a freshly materialized phase block', () => {
    const sim = game({ platforms: [floor, { x: 100, y: 460, w: 100, h: 30, phase: 'night' }] })
    const p = sim.state.players.sun
    sim.step({ moon: { shift: true } })
    expect(p.y).toBe(500)
    run(sim, 50, { right: true })
    expect(p.x).toBeGreaterThan(220)
    run(sim, 50, { left: true })
    expect(p.x).toBe(200 + HERO_W / 2)
  })

  it('carries riders in both axes over a full period and releases them on jump', () => {
    const sim = game({
      platforms: [{ ...floor, w: 200, oneWay: true, motion: { dx: 240, dy: -90, period: 4 } }],
    })
    const { sun, moon } = sim.state.players
    run(sim, 240)
    expect(sun.x).toBeCloseTo(390)
    expect(sun.y).toBeCloseTo(410)
    run(sim, 240)
    expect(sun.x).toBeCloseTo(150)
    expect(sun.y).toBeCloseTo(500)
    run(sim, 40, { jump: true })
    expect(sun.x).toBeLessThan(151)
    expect(moon.x).toBeGreaterThan(65)
    expect(moon.grounded).toBe(true)
  })
})

describe('co-operative puzzles', () => {
  it('checks both identities at once and latches a gate only after success', () => {
    const sim = game({
      plates: [
        { x: 50, y: 500, w: 50, id: 'a', hero: 'sun' },
        { x: 150, y: 500, w: 50, id: 'b', hero: 'moon' },
      ],
      gates: [{ x: 200, y: 400, w: 40, h: 100, requires: ['a', 'b'], latch: true }],
    })
    const s = sim.state
    sim.step()
    expect(s.plates.map((p) => p.pressed)).toEqual([false, false])
    s.players.sun.x = 50
    sim.step()
    expect(s.gates[0].open).toBe(false)
    s.players.moon.x = 150
    const events = sim.step()
    expect(events.map((e) => e.type)).toEqual(['plate', 'gate'])
    run(sim, 90, { right: true }, { right: true })
    expect(s.gates[0].open).toBe(true)
    expect(s.players.sun.x).toBeGreaterThan(240)
    expect(s.players.moon.x).toBeGreaterThan(240)
  })

  it('pushes a crate with a passenger to a wall without penetration and holds a switch', () => {
    const sim = game({
      platforms: [floor, { x: 370, y: 400, w: 20, h: 100 }],
      spawn: { sun: { x: 150, y: 500 }, moon: { x: 240, y: 500 - CRATE_SIZE } },
      crates: [{ x: 240, y: 500 }],
      plates: [{ x: 346, y: 500, id: 'block', w: 40 }],
      gates: [{ x: 850, y: 400, w: 40, h: 100, requires: ['block'] }],
    })
    const s = sim.state
    run(sim, 125, { right: true })
    expect(s.crates[0].x).toBe(370 - CRATE_SIZE / 2)
    expect(s.players.moon.x).toBeCloseTo(346)
    expect(s.players.sun.x).toBe(370 - CRATE_SIZE - HERO_W / 2)
    run(sim, 80, { left: true })
    expect(s.plates[0].pressed).toBe(true)
    expect(s.gates[0].open).toBe(true)
  })

  it('requires an unlocked exit and both players in range before finishing', () => {
    const sim = game({
      exit: { x: 100, y: 500 },
      plates: [{ x: 240, y: 500, id: 'plate', w: 30 }],
      gates: [{ x: 95, y: 420, w: 10, h: 80, requires: ['plate'], latch: true }],
    })
    const s = sim.state
    sim.step()
    expect(s.complete).toBe(false)
    run(sim, 45, { right: true })
    expect(s.players.moon.atExit).toBe(true)
    expect(s.complete).toBe(false)
    const events = run(sim, 90, { left: true })
    expect(events.filter((e) => e.type === 'complete')).toHaveLength(1)
    expect(s.complete).toBe(true)
    const snapshot = sim.snapshot()
    sim.step({ sun: { right: true } })
    expect(sim.snapshot()).toEqual(snapshot)
  })

  it('restores both at the checkpoint on a fall and keeps collected stars until reset', () => {
    const sim = game({
      checkpoint: { x: 260, y: 500 },
      platforms: [{ ...floor, w: 360 }],
      stars: [{ x: 260, y: 460 }],
    })
    const s = sim.state
    run(sim, 40, { right: true }, { shift: true })
    expect(s.stars).toEqual([true])
    expect(s.checkpoint).toBe(true)
    run(sim, 130, { right: true, shift: true })
    expect(s.respawning).toBeGreaterThan(0)
    expect(s.phase).toBe('day')
    run(sim, 50)
    expect(s.deaths).toBe(1)
    expect(s.players.sun.x).toBe(234)
    expect(s.players.moon.x).toBe(286)
    expect(s.stars).toEqual([true])
    expect(s.phase).toBe('night')
    sim.reset()
    expect(sim.state.stars).toEqual([false])
    expect(sim.state.checkpoint).toBe(false)
    expect(sim.state.deaths).toBe(0)
  })

  it('applies spike damage only in their active phase, once per death', () => {
    const sim = game({ spikes: [{ x: 135, y: 470, w: 30, h: 30, phase: 'night' }] })
    run(sim, 90)
    expect(sim.state.deaths).toBe(0)
    const events = run(sim, 60, {}, { shift: true })
    expect(sim.state.deaths).toBe(1)
    expect(events.map((e) => e.type)).toEqual(['shift', 'death', 'respawn'])
  })

  it('avoids respawning directly on a spike beside a checkpoint', () => {
    const sim = game({
      checkpoint: { x: 300, y: 500 },
      spikes: [{ x: 260, y: 471, w: 20, h: 29 }],
    })
    sim.state.players.sun.x = 300
    sim.step()
    sim.state.players.sun.x = 270
    run(sim, 150)
    expect(sim.state.checkpoint).toBe(true)
    expect(sim.state.deaths).toBe(1)
    expect(sim.state.players.sun.x).toBe(300)
    expect(sim.state.players.moon.x).toBe(326)
  })

  it('restores a lost crate instead of leaving the team stranded', () => {
    const sim = game({
      platforms: [{ ...floor, w: 250 }],
      crates: [{ x: 220, y: 500 }],
    })
    run(sim, 65, { right: true })
    const events = run(sim, 150)
    expect(events.find((e) => e.type === 'death')?.hero).toBeUndefined()
    expect(sim.state.deaths).toBe(1)
    expect(sim.state.crates[0].x).toBe(220)
    expect(sim.state.crates[0].grounded).toBe(true)
  })
})

describe('synchronization', () => {
  it('produces the same events and snapshot when replaying from a JSON checkpoint', () => {
    const options: Partial<Level> = {
      world: 3,
      platforms: [
        { ...floor, w: 460, motion: { dx: 160, dy: -125, period: 3.2 }, oneWay: true },
        { x: 550, y: 430, w: 440, h: 20, phase: 'night' },
      ],
      stars: [{ x: 370, y: 240 }],
      crates: [{ x: 230, y: 500 }],
    }
    const a = game(options)
    const b = game(options)
    run(a, 9, { jump: true }, { shift: true })
    run(a, 7, { jump: true, shift: true })
    b.restore(JSON.parse(JSON.stringify(a.snapshot())))
    const left: string[] = [],
      right: string[] = []
    for (let i = 0; i < 3600; i++) {
      const keys: Inputs = {
        sun: { right: i % 240 < 110, left: i % 240 > 210, jump: i % 180 < 70, shift: i % 81 === 0 },
        moon: { right: i % 300 < 180, jump: i % 89 < 38, shift: i % 105 === 0 },
      }
      for (const e of a.step(keys)) left.push(JSON.stringify(e))
      for (const e of b.step(keys)) right.push(JSON.stringify(e))
    }
    expect(left.length).toBeGreaterThan(30)
    expect(left).toEqual(right)
    expect(a.snapshot()).toEqual(b.snapshot())
    expect(a.state.time).toBe(a.state.tick * STEP)
  })
})
