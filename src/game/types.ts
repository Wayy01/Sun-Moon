export const WIDTH = 1440
export const HEIGHT = 720
export const STEP = 1 / 120
export const HERO_W = 36
export const HERO_H = 48
export const CRATE_SIZE = 48

export type Hero = 'sun' | 'moon'
export type Phase = 'day' | 'night'
export type Pair<T> = Record<Hero, T>
export interface Point {
  x: number
  y: number
}
export interface Rect extends Point {
  w: number
  h: number
}

// Positions are center/feet, except rectangles (top left) and stars (center).
// Motion travels from the initial position to the offset in half the period (seconds).
export interface Platform extends Rect {
  phase?: Phase
  oneWay?: boolean
  motion?: { dx: number; dy: number; period: number }
}
export interface Spike extends Rect {
  phase?: Phase
}
export interface Plate extends Point {
  id: string
  w: number
  hero?: Hero
}
export interface Gate extends Rect {
  requires: string[]
  latch?: boolean
}
export interface Level {
  id: number // global, starting with 1
  name: string
  world: 1 | 2 | 3 // 1 jump only, 2 unlocks glide, 3 adds double jump
  hint: string
  phase?: Phase // default day
  spawn: Pair<Point>
  exit: Point // both players within 68px horizontally and 48px vertically
  platforms: Platform[]
  stars: Point[]
  spikes?: Spike[]
  checkpoint?: Point // either player activates, then both respawn here +/- 26
  plates?: Plate[] // center/base, hero-specific plates cannot be held by crates
  gates?: Gate[] // requires ALL named plates, latch keeps the gate open until death
  crates?: Point[]
}

export interface Controls {
  left?: boolean
  right?: boolean
  jump?: boolean
  shift?: boolean
}
export type Inputs = Partial<Pair<Controls>>

export interface Body extends Point {
  vx: number
  vy: number
  grounded: boolean
  platform: number // index in platforms, -1 if none
}
export interface Player extends Body {
  hero: Hero
  facing: 1 | -1
  gliding: boolean
  doubleJumped: boolean
  atExit: boolean
  coyote: number
  buffer: number
}
export interface GameState {
  tick: number
  time: number // seconds played, including deaths
  phase: Phase
  cooldown: number
  players: Pair<Player>
  platforms: (Platform & { active: boolean })[]
  crates: Body[]
  plates: (Plate & { pressed: boolean })[]
  gates: (Gate & { open: boolean })[]
  stars: boolean[] // true = collected, retained after death
  checkpoint: boolean
  deaths: number
  respawning: number // seconds remaining, zero when alive
  complete: boolean
}
export interface GameEvent extends Point {
  type:
    | 'jump'
    | 'doubleJump'
    | 'land'
    | 'shift'
    | 'star'
    | 'plate'
    | 'gate'
    | 'checkpoint'
    | 'death'
    | 'respawn'
    | 'complete'
  hero?: Hero
}
