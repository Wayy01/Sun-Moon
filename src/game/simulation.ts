import { CRATE_SIZE, HEIGHT, HERO_H, HERO_W, STEP, WIDTH } from './types'
import type {
  Body,
  Controls,
  GameEvent,
  GameState,
  Hero,
  Inputs,
  Level,
  Pair,
  Phase,
  Player,
  Point,
  Rect,
} from './types'

const HEROES: Hero[] = ['sun', 'moon']
const EPS = 1e-6
const SPEED = 310
const JUMP = 756
const GRAVITY = 1935
const FALL = 930
const GLIDE = 125
// The characters' round bodies are wider than their forgiving terrain hitboxes.
const SIDE_GAP = 46

interface Block extends Rect {
  oneWay?: boolean
  crate?: Body
}

export interface Snapshot {
  state: GameState
  held: Pair<Controls>
  pending: Hero | null
  checkpointPhase: Phase
}

function body(at: Point): Body {
  return { x: at.x, y: at.y, vx: 0, vy: 0, grounded: true, platform: -1 }
}

function player(hero: Hero, at: Point): Player {
  return {
    ...body(at),
    hero,
    facing: 1,
    gliding: false,
    doubleJumped: false,
    atExit: false,
    coyote: 0,
    buffer: 0,
  }
}

function half(b: Body) {
  return ('hero' in b ? HERO_W : CRATE_SIZE) / 2
}
function height(b: Body) {
  return 'hero' in b ? HERO_H : CRATE_SIZE
}

function overlapsX(b: Body, r: Rect, inset = 0) {
  return b.x + half(b) > r.x + inset + EPS && b.x - half(b) < r.x + r.w - inset - EPS
}

function overlapsY(b: Body, r: Rect, inset = 0) {
  return b.y > r.y + inset + EPS && b.y - height(b) < r.y + r.h - inset - EPS
}

function box(crate: Body): Block {
  return { x: crate.x - CRATE_SIZE / 2, y: crate.y - CRATE_SIZE, w: CRATE_SIZE, h: CRATE_SIZE, crate }
}

function towards(value: number, goal: number, amount: number) {
  return value + Math.sign(goal - value) * Math.min(Math.abs(value - goal), amount)
}

function countdown(t: number) {
  return t <= STEP + EPS ? 0 : t - STEP
}

function initialState(level: Level): GameState {
  const phase = level.phase ?? 'day'
  return {
    tick: 0,
    time: 0,
    phase,
    cooldown: 0,
    players: { sun: player('sun', level.spawn.sun), moon: player('moon', level.spawn.moon) },
    platforms: level.platforms.map((p) => ({ ...p, active: !p.phase || p.phase === phase })),
    crates: (level.crates ?? []).map(body),
    plates: (level.plates ?? []).map((p) => ({ ...p, pressed: false })),
    gates: (level.gates ?? []).map((g) => ({ ...g, open: false })),
    checkpoint: false,
    stars: level.stars.map(() => false),
    deaths: 0,
    respawning: 0,
    complete: false,
  }
}

// One step is exactly 1/120 s. The caller owns the wall clock and presentation.
export class Simulation {
  readonly level: Level
  state: GameState
  private held: Pair<Controls> = { sun: {}, moon: {} }
  private pending: Hero | null = null
  private checkpointPhase: Phase
  private obstacles: Block[] = []
  private events: GameEvent[] = []

  constructor(level: Level) {
    this.level = level
    this.state = initialState(level)
    this.checkpointPhase = this.state.phase
    this.placeActors()
  }

  reset() {
    this.state = initialState(this.level)
    this.held = { sun: {}, moon: {} }
    this.pending = null
    this.checkpointPhase = this.state.phase
    this.placeActors()
  }

  snapshot(): Snapshot {
    return structuredClone({
      state: this.state,
      held: this.held,
      pending: this.pending,
      checkpointPhase: this.checkpointPhase,
    })
  }

  restore(snapshot: Snapshot) {
    const copy = structuredClone(snapshot)
    this.state = copy.state
    this.held = copy.held
    this.pending = copy.pending
    this.checkpointPhase = copy.checkpointPhase
    this.buildObstacles()
  }

  private buildObstacles() {
    const s = this.state
    this.obstacles = [
      ...s.platforms.filter((p) => p.active),
      ...s.gates.filter((g) => !g.open),
      ...s.crates.map(box),
    ]
  }

  private placeActors() {
    const s = this.state
    const cp = s.checkpoint && this.level.checkpoint
    s.crates = (this.level.crates ?? []).map(body)
    this.buildObstacles()
    for (const hero of HEROES) {
      const at = cp ? { x: cp.x + (hero === 'sun' ? -26 : 26), y: cp.y } : this.level.spawn[hero]
      const p = player(hero, at)
      // Keep respawns safe even when a beacon sits beside a hazard or ledge.
      if (cp && (this.onSpikes(p) || !this.support(p) || !this.fits(p, p.x, p.y))) p.x = cp.x
      if (this.level.exit.x < p.x) p.facing = -1
      s.players[hero] = p
    }
    for (const b of [...s.crates, s.players.sun, s.players.moon]) {
      const support = this.support(b)
      b.platform = support ? s.platforms.findIndex((p) => p === support) : -1
      b.grounded = !!support
    }
  }

  private support(b: Body) {
    return this.obstacles.find((o) => o.crate !== b && Math.abs(o.y - b.y) < EPS && overlapsX(b, o))
  }

  private emit(type: GameEvent['type'], point: Point, hero?: Hero) {
    this.events.push({ type, x: point.x, y: point.y, ...(hero ? { hero } : {}) })
  }

  private respawn() {
    const s = this.state
    s.phase = this.checkpointPhase
    s.cooldown = 0
    this.pending = null
    for (const plate of s.plates) plate.pressed = false
    for (const gate of s.gates) gate.open = false
    for (const p of s.platforms) p.active = !p.phase || p.phase === s.phase
    this.placeActors()
    this.emit('respawn', s.players.sun)
  }

  private shift(inputs: Inputs) {
    const s = this.state
    s.cooldown = countdown(s.cooldown)
    const sun = inputs.sun?.shift && !this.held.sun.shift
    const moon = inputs.moon?.shift && !this.held.moon.shift
    if (sun || moon) {
      const next = s.phase === 'day' ? 'moon' : 'sun'
      this.pending = (next === 'sun' ? sun : moon) ? next : null
    }
    if (!this.pending || s.cooldown > 0) return
    const hero = this.pending
    this.pending = null
    s.phase = hero === 'sun' ? 'day' : 'night'
    s.cooldown = 0.2
    this.emit('shift', s.players[hero], hero)
  }

  // Only block a face crossed on this tick. A bridge appearing around a player
  // must let them leave, never teleport them through a wall or trap them.
  private moveX(b: Body, dx: number, ignore?: Block, push = false) {
    if (!dx) return
    const right = dx > 0
    const edge = b.x + (right ? half(b) : -half(b))
    let allowed = right ? Math.min(dx, WIDTH - edge) : Math.max(dx, -edge)
    let hit: Block | undefined
    for (const o of this.obstacles) {
      if (o === ignore || o.crate === b || o.oneWay || !overlapsY(b, o)) continue
      const d = (right ? o.x : o.x + o.w) - edge
      if (right ? d >= -EPS && d < allowed : d <= EPS && d > allowed) {
        allowed = d
        hit = o
      }
    }
    if (push && hit?.crate) {
      const crate = hit.crate
      const oldX = crate.x
      const delta = Math.sign(dx) * Math.min(Math.abs(dx - allowed), 158 * STEP)
      this.moveX(crate, delta)
      this.syncCrate(crate, oldX, crate.y)
      allowed += crate.x - oldX
    }
    if (!('hero' in b)) {
      for (const hero of HEROES) {
        const p = this.state.players[hero]
        if (!overlapsY(p, box(b))) continue
        const d = p.x + (right ? -HERO_W / 2 : HERO_W / 2) - edge
        if (right ? d >= -EPS && d < allowed : d <= EPS && d > allowed) allowed = d
      }
    }
    b.x += allowed
    if (Math.abs(dx - allowed) > EPS) b.vx = allowed / STEP
  }

  private fits(b: Body, x: number, y: number) {
    if (x < half(b) || x > WIDTH - half(b) || y < height(b)) return false
    const test = { ...b, x, y }
    return !this.obstacles.some(
      (o) => o.crate !== b && !o.oneWay && overlapsX(test, o) && overlapsY(test, o),
    )
  }

  private moveY(b: Body, dy: number, ignore?: Block) {
    const down = dy >= 0
    const edge = down ? b.y : b.y - height(b)
    let allowed = down ? dy : Math.max(dy, -edge)
    let hit: Block | undefined
    for (const o of this.obstacles) {
      if (o === ignore || o.crate === b || (!down && o.oneWay) || !overlapsX(b, o)) continue
      const d = (down ? o.y : o.y + o.h) - edge
      if (down ? d >= -EPS && d <= allowed + EPS : d <= EPS && d >= allowed - EPS) {
        // Brush past the last few pixels of a ceiling instead of losing a jump.
        if (!down && 'hero' in b) {
          const side = b.x < o.x + o.w / 2 ? o.x - half(b) : o.x + o.w + half(b)
          if (Math.abs(side - b.x) <= 5 && this.fits(b, side, b.y + dy)) {
            b.x = side
            continue
          }
        }
        hit = o
        allowed = d
      }
    }
    b.y += allowed
    if (hit || Math.abs(dy - allowed) > EPS) b.vy = 0
    return down ? hit : undefined
  }

  private fall(b: Body) {
    const support = this.moveY(b, b.vy * STEP)
    b.grounded = !!support
    b.platform = support ? this.state.platforms.findIndex((p) => p === support) : -1
  }

  private syncCrate(crate: Body, x: number, y: number) {
    const block = this.obstacles.find((o) => o.crate === crate)!
    const riders = HEROES.map((h) => this.state.players[h]).filter(
      (p) => p.grounded && Math.abs(p.y - block.y) < EPS && overlapsX(p, block),
    )
    block.x = crate.x - half(crate)
    block.y = crate.y - height(crate)
    for (const p of riders) {
      this.moveX(p, crate.x - x, block)
      this.moveY(p, crate.y - y, block)
    }
  }

  private movePlatforms() {
    const s = this.state
    const bodies = [...s.crates, s.players.sun, s.players.moon]
    const appearing = s.platforms.filter((p) => !p.active && p.phase === s.phase)
    for (const p of s.platforms) p.active = !p.phase || p.phase === s.phase
    this.buildObstacles()
    s.platforms.forEach((p, index) => {
      if (!p.motion) return
      const origin = this.level.platforms[index]
      const f = (1 - Math.cos((s.time * Math.PI * 2) / p.motion.period)) * 0.5
      const old = { ...p }
      p.x = origin.x + p.motion.dx * f
      p.y = origin.y + p.motion.dy * f
      if (!p.active) return
      for (const b of bodies) {
        const x = b.x,
          y = b.y
        if (b.grounded && b.platform === index) {
          this.moveX(b, p.x - old.x, p)
          this.moveY(b, p.y - old.y, p)
        } else if (overlapsX(b, p) && b.y <= old.y + EPS && b.y > p.y && b.vy >= 0) {
          this.moveY(b, p.y - b.y, p)
        } else if (!p.oneWay && overlapsY(b, p) && overlapsX(b, p)) {
          if (b.x + half(b) <= old.x + EPS) this.moveX(b, p.x - half(b) - b.x, p)
          else if (b.x - half(b) >= old.x + old.w - EPS) this.moveX(b, p.x + p.w + half(b) - b.x, p)
          else if (b.y - height(b) >= old.y + old.h - EPS) this.moveY(b, p.y + p.h + height(b) - b.y, p)
        }
        if (!('hero' in b) && (b.x !== x || b.y !== y)) this.syncCrate(b, x, y)
      }
    })
    for (const p of appearing) {
      for (const b of bodies) {
        // A few pixels of forgiveness when materializing a bridge mid-fall.
        if (b.vy < 0 || b.y <= p.y || b.y - p.y > 8 || !overlapsX(b, p) || !this.fits(b, b.x, p.y))
          continue
        const y = b.y
        b.y = p.y
        if (!('hero' in b)) this.syncCrate(b, b.x, y)
      }
    }
  }

  private preparePlayer(p: Player, input: Controls) {
    const direction = Number(!!input.right) - Number(!!input.left)
    if (direction) p.facing = direction > 0 ? 1 : -1
    const accel = p.grounded ? (direction ? 3100 : 3600) : direction ? 2050 : 1250
    p.vx = towards(p.vx, direction * SPEED, accel * STEP)
    p.coyote = p.grounded ? 0.1 : countdown(p.coyote)
    p.buffer = input.jump && !this.held[p.hero].jump ? 0.12 : countdown(p.buffer)
    if (p.buffer && (p.coyote || (this.level.world >= 3 && !p.doubleJumped))) {
      p.doubleJumped = !p.coyote
      p.vy = -JUMP * (p.doubleJumped ? 0.94 : 1)
      p.grounded = false
      p.platform = -1
      p.buffer = p.coyote = 0
      this.emit(p.doubleJumped ? 'doubleJump' : 'jump', p, p.hero)
    }
    if (!input.jump && p.vy < -335) p.vy = -335
    p.gliding = !!input.jump && !p.grounded && p.vy >= 0 && this.level.world >= 2
    p.vy = Math.min(p.vy + GRAVITY * STEP, p.gliding ? GLIDE : FALL)
  }

  private movePlayer(p: Player) {
    this.moveX(p, p.vx * STEP, undefined, p.grounded)
    const airborne = !p.grounded
    const speed = p.vy
    this.fall(p)
    if (p.grounded) {
      p.gliding = p.doubleJumped = false
      if (airborne && speed >= 100) this.emit('land', p, p.hero)
    }
  }

  private movePlayers(inputs: Inputs) {
    const { sun, moon } = this.state.players
    this.preparePlayer(sun, inputs.sun ?? {})
    this.preparePlayer(moon, inputs.moon ?? {})
    // Airborne players can jump past each other. At an exact overlap after
    // landing, either direction separates them, so allow both.
    if (
      !sun.grounded ||
      !moon.grounded ||
      Math.abs(sun.y - moon.y) >= HERO_H ||
      Math.abs(sun.x - moon.x) < EPS
    ) {
      this.movePlayer(sun)
      this.movePlayer(moon)
      return
    }

    // Only limit steps toward each other. Never push an idle partner, even if
    // a jump or a checkpoint left less than the usual distance between them.
    const left = sun.x <= moon.x ? sun : moon
    const right = left === sun ? moon : sun
    const maxClosingSpeed = () => Math.max(0, right.x - left.x - SIDE_GAP) / STEP
    if (left.vx > 0 && right.vx < 0) {
      const fraction = Math.min(1, maxClosingSpeed() / (left.vx - right.vx))
      left.vx *= fraction
      right.vx *= fraction
    }
    // Move the leader first so the follower can match their actual step,
    // including when the leader runs into a wall or pushes a crate.
    if (right.vx >= 0) {
      this.movePlayer(right)
      left.vx = Math.min(left.vx, maxClosingSpeed())
      this.movePlayer(left)
    } else {
      this.movePlayer(left)
      right.vx = Math.max(right.vx, -maxClosingSpeed())
      this.movePlayer(right)
    }
  }

  private switches() {
    const s = this.state
    const bodies = [s.players.sun, s.players.moon, ...s.crates]
    for (const plate of s.plates) {
      const pressed = bodies.some(
        (b) =>
          b.grounded &&
          Math.abs(b.y - plate.y) < 3 &&
          Math.abs(b.x - plate.x) < plate.w / 2 + half(b) - 5 &&
          (!plate.hero || ('hero' in b && b.hero === plate.hero)),
      )
      if (pressed && !plate.pressed) this.emit('plate', plate)
      plate.pressed = pressed
    }
    for (const gate of s.gates) {
      if (gate.open && gate.latch) continue
      const open = gate.requires.every((id) => s.plates.some((p) => p.id === id && p.pressed))
      if (open && !gate.open) this.emit('gate', { x: gate.x + gate.w / 2, y: gate.y + gate.h })
      gate.open = open
    }
  }

  private interact() {
    const s = this.state
    const cp = this.level.checkpoint
    const exit = this.level.exit
    const locked = s.gates.some(
      (g) => !g.open && exit.x >= g.x && exit.x <= g.x + g.w && exit.y >= g.y && exit.y <= g.y + g.h,
    )
    for (const hero of HEROES) {
      const p = s.players[hero]
      this.level.stars.forEach((star, i) => {
        if (s.stars[i]) return
        const dx = Math.max(Math.abs(p.x - star.x) - HERO_W / 2, 0)
        const dy = Math.max(Math.abs(p.y - HERO_H / 2 - star.y) - HERO_H / 2, 0)
        if (dx * dx + dy * dy <= 16 * 16) {
          s.stars[i] = true
          this.emit('star', star, hero)
        }
      })
      if (cp && !s.checkpoint && Math.abs(p.x - cp.x) <= 42 && Math.abs(p.y - cp.y) <= 40) {
        s.checkpoint = true
        this.checkpointPhase = s.phase
        this.emit('checkpoint', cp, hero)
      }
      p.atExit = !locked && Math.abs(p.x - exit.x) <= 68 && Math.abs(p.y - exit.y) <= 48
    }
    if (s.players.sun.atExit && s.players.moon.atExit) {
      s.complete = true
      this.emit('complete', exit)
    }
  }

  private onSpikes(b: Body) {
    return this.level.spikes?.some(
      (o) => (!o.phase || o.phase === this.state.phase) && overlapsX(b, o, 6) && overlapsY(b, o, 4),
    )
  }

  private danger() {
    const s = this.state
    for (const b of [s.players.sun, s.players.moon, ...s.crates]) {
      if (this.onSpikes(b) || b.y > HEIGHT + height(b)) {
        s.respawning = 0.4
        s.deaths++
        this.emit(
          'death',
          { x: b.x, y: Math.min(b.y, HEIGHT) },
          'hero' in b ? (b as Player).hero : undefined,
        )
        return true
      }
    }
    return false
  }

  step(inputs: Inputs = {}): GameEvent[] {
    this.events = []
    const s = this.state
    if (s.complete) return this.events
    s.time = ++s.tick * STEP
    if (s.respawning) {
      s.respawning = countdown(s.respawning)
      if (!s.respawning) this.respawn()
    } else {
      this.shift(inputs)
      this.movePlatforms()
      for (const c of s.crates) {
        const y = c.y
        c.vx = 0
        c.vy = Math.min(c.vy + GRAVITY * STEP, FALL)
        this.fall(c)
        if (y !== c.y) this.syncCrate(c, c.x, y)
      }
      this.movePlayers(inputs)
      if (!this.danger()) {
        this.switches()
        this.interact()
      }
    }
    this.held = { sun: { ...inputs.sun }, moon: { ...inputs.moon } }
    return this.events
  }
}
