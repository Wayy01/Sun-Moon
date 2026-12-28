import { expect, it } from 'vitest'
import { Simulation } from '../src/game/simulation'
import type { Hero, Inputs, Level, Phase } from '../src/game/types'
import { levels } from '../src/levels'

// Input-only walkthroughs. Never teleport players, set a phase directly, or
// edit the model. Each route must open its own locks and get both heroes home.
function play(level: Level, retry = false) {
  const sim = new Simulation(level)
  const { state } = sim
  const { players } = state
  function check(condition: boolean, message: string) {
    if (condition) return
    const coords = (hero: Hero) => {
      const { x, y } = players[hero]
      return [Math.round(x), Math.round(y)].join(',')
    }
    throw new Error(
      `${message} at ${state.time.toFixed(2)}s, Sun(${coords('sun')}), Moon(${coords('moon')}), stars ${state.stars}`,
    )
  }
  let expectedDeaths = 0
  function tick(input?: Inputs) {
    sim.step(input)
    check(state.deaths === expectedDeaths, 'Died')
  }
  function shift(phase: Phase) {
    if (phase !== state.phase) tick({ [phase === 'day' ? 'sun' : 'moon']: { shift: true } })
    tick()
    check(state.phase === phase, 'Shift failed')
  }
  function beacon() {
    check(state.checkpoint, 'Missed the beacon')
    if (!retry) return

    // Walk into the pit, then leave both controls untouched. The respawn
    // point must be safe to stand on in either phase, even near thorns.
    for (let i = 0; i < 240 && !state.deaths; i++) sim.step({ sun: { left: true } })
    check(state.deaths === 1, 'Expected a fall')
    expectedDeaths++
    for (let i = 0; i < 120; i++) tick()
    for (const phase of ['day', 'night'] as const) {
      shift(phase)
      for (let i = 0; i < 45; i++) tick()
      check(players.sun.grounded && players.moon.grounded, 'Unsafe beacon')
    }
  }
  function wait(platform: number, fraction: number) {
    const period = state.platforms[platform].motion!.period
    const remaining = (fraction * period - (state.time % period) + period) % period
    for (let i = 0; i < Math.round(remaining * 120); i++) tick()
  }

  // Steer toward an x coordinate, braking as we approach. The simulation
  // decides which ledge we actually land on, including moving platforms.
  function go(x: number, jumping: boolean, hero?: Hero, second = 0, swap?: Phase) {
    const team: Hero[] = hero ? [hero] : ['sun', 'moon']
    // Leave enough room to land side by side while travelling together.
    const left = players.sun.x <= players.moon.x ? 'sun' : 'moon'
    const target = (h: Hero) => (hero ? x : x + (h === left ? -24 : 24))
    for (let frame = 0; frame < 540 && !state.complete; frame++) {
      const input: Inputs = {}
      for (const h of team) {
        const p = players[h]
        const brake = p.grounded ? 3600 : 1250
        const d = target(h) - p.x - (p.vx * Math.abs(p.vx)) / (2 * brake)
        input[h] = {
          left: d < -3,
          right: d > 3,
          jump: jumping && (frame === 0 || !p.grounded) && frame !== second - 1,
        }
      }
      if (swap && frame === 32) input[swap === 'day' ? 'sun' : 'moon']!.shift = true
      tick(input)
      if (team.every((h) => players[h].grounded && Math.abs(target(h) - players[h].x) <= 5)) {
        tick()
        return
      }
    }
    check(state.complete, 'Failed to reach ' + x)
  }

  const walk = (x: number, hero?: Hero) => go(x, false, hero)
  const jump = (x: number, hero?: Hero) => go(x, true, hero)
  const double = (x: number, hero?: Hero, swap?: Phase) => go(x, true, hero, 47, swap)
  return { walk, jump, double, wait, shift, beacon, state }
}

const routes: ((game: ReturnType<typeof play>) => void)[] = [
  ({ walk, jump, shift }) => {
    walk(309)
    jump(498)
    walk(564)
    jump(750)
    walk(862)
    shift('night')
    jump(1036)
    walk(1098)
    jump(1266)
  },
  ({ walk, jump, shift }) => {
    walk(254)
    jump(452)
    walk(507)
    jump(694)
    shift('day')
    walk(891)
    jump(1056)
    jump(1063)
    walk(1111)
    jump(1300)
  },
  ({ walk, jump, shift }) => {
    walk(222)
    jump(389)
    walk(416)
    jump(601)
    jump(693, 'sun')
    jump(575, 'sun')
    shift('night')
    for (const hero of ['moon', 'sun'] as const) {
      walk(770, hero)
      jump(942, hero)
      walk(981, hero)
      jump(1170, hero)
    }
    walk(1322)
  },
  ({ walk, jump, shift }) => {
    walk(1034)
    jump(994)
    jump(994)
    jump(912)
    jump(720)
    walk(650)
    jump(482)
    shift('day')
    walk(418)
    jump(258)
    jump(105)
  },
  ({ walk, jump, wait, shift, beacon }) => {
    walk(201)
    wait(1, 0.88)
    jump(392)
    wait(1, 0.49)
    jump(848)
    beacon()
    shift('night')
    walk(983)
    jump(1132)
    walk(1159)
    jump(1326)
  },
  ({ walk, jump, shift }) => {
    walk(238)
    jump(728)
    jump(955)
    shift('night')
    jump(1140)
    jump(1334)
  },
  ({ walk, jump, shift }) => {
    walk(224)
    jump(572)
    jump(894)
    jump(1191, 'sun')
    jump(894, 'sun')
    walk(829)
    shift('night')
    jump(498)
    jump(157)
  },
  ({ walk, jump, wait, shift }) => {
    walk(232)
    jump(450, 'moon')
    jump(679, 'moon')
    shift('day')
    jump(475, 'sun')
    jump(684, 'sun')
    walk(778, 'sun')
    wait(5, 0.84)
    jump(946, 'sun')
    wait(5, 0.5)
    jump(1262, 'sun')
    jump(1270, 'moon')
  },
  ({ walk, jump, shift }) => {
    walk(1056)
    jump(1176)
    jump(951)
    shift('night')
    jump(783)
    jump(543)
    jump(310, 'moon')
    jump(301, 'sun')
    jump(109)
  },
  ({ walk, jump, wait, shift, beacon }) => {
    walk(219)
    wait(1, 0.81)
    jump(425)
    wait(1, 0.45)
    jump(1002)
    beacon()
    shift('day')
    wait(3, 0.82)
    jump(1234)
    walk(1300)
    wait(3, 0.5)
    jump(1018)
    shift('night')
    for (const hero of ['moon', 'sun'] as const) {
      if (hero === 'moon') jump(866, hero)
      else walk(866, hero)
      jump(528, hero)
    }
    jump(198)
  },
  ({ walk, double, shift, jump }) => {
    walk(238)
    double(432)
    double(716)
    shift('night')
    jump(1023)
    jump(1308)
  },
  ({ walk, double, shift, jump }) => {
    walk(505, 'sun')
    double(324, 'sun')
    double(91, 'sun')
    shift('night')
    walk(930, 'moon')
    double(1117, 'moon')
    double(1328, 'moon')
    walk(157, 'sun')
    walk(1282, 'moon')
    jump(635, 'sun')
    jump(808, 'moon')
    jump(720)
  },
  ({ walk, jump, double, wait, shift }) => {
    walk(195)
    wait(1, 0.82)
    jump(465)
    wait(1, 0.5)
    double(868, undefined, 'night')
    jump(1257, 'sun')
    shift('day')
    jump(1250, 'moon')
    walk(1395)
    walk(1395, 'moon')
    walk(1320)
  },
  ({ walk, jump, double, wait, shift }) => {
    walk(1034)
    jump(1162)
    jump(932)
    shift('night')
    wait(1, 0.91)
    jump(710)
    wait(1, 0.47)
    double(153)
    double(722, 'sun')
    double(669, 'moon')
    jump(1329)
  },
  ({ walk, jump, double, wait, shift, beacon }) => {
    walk(188)
    wait(1, 0.87)
    jump(383)
    wait(1, 0.49)
    jump(795)
    beacon()
    shift('day')
    wait(3, 0.83)
    jump(1015)
    wait(3, 0.49)
    jump(1227, 'sun')
    double(650, 'moon', 'night')
    jump(210, 'moon')
    jump(670, 'moon')
    double(1304, 'moon')
    walk(1355, 'moon')
    walk(1300, 'sun')
  },
]

for (const level of levels) {
  it(`${level.id}. ${level.name} can be cleared with all three stars`, () => {
    const run = play(level)
    routes[level.id - 1](run)
    expect(run.state.deaths).toBe(0)
    expect(run.state.complete).toBe(true)
    expect(run.state.stars).toEqual([true, true, true])
  })
  if (level.checkpoint) {
    it(`${level.name} is solvable after a checkpoint respawn`, () => {
      const run = play(level, true)
      routes[level.id - 1](run)
      expect(run.state.deaths).toBe(1)
      expect(run.state.complete).toBe(true)
      expect(run.state.stars).toEqual([true, true, true])
    })
  }
}
