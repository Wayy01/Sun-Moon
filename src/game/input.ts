import type { Hero, Controls, Pair } from './types'
const bindings: Record<string, [Hero, keyof Controls]> = {
  KeyA: ['sun', 'left'],
  KeyD: ['sun', 'right'],
  KeyW: ['sun', 'jump'],
  KeyS: ['sun', 'shift'],
  ArrowLeft: ['moon', 'left'],
  ArrowRight: ['moon', 'right'],
  ArrowUp: ['moon', 'jump'],
  ArrowDown: ['moon', 'shift'],
  Space: ['sun', 'jump'],
}
export class Input {
  keys = new Set<string>()
  touches = new Map<number, keyof Controls>()
  private latch: Pair<Controls> = { sun: {}, moon: {} }
  role?: Hero
  focus: Hero = 'sun'
  constructor(
    pad: HTMLElement,
    private enabled: () => boolean,
  ) {
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !(e.code in bindings) || !enabled()) return
      e.preventDefault()
      if (e.repeat) return
      this.keys.add(e.code)
      const [who, action] = bindings[e.code]
      this.latch[this.role || who][action] = true
      this.paint()
    })
    window.addEventListener('keyup', (e) => {
      if (this.keys.delete(e.code)) this.paint()
    })
    const touch = (e: PointerEvent) => {
      if (!enabled()) return
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-move]')
      const action = el?.dataset.move as keyof Controls | undefined
      if (e.type === 'pointerdown') {
        if (!action) return
        e.preventDefault()
        pad.setPointerCapture(e.pointerId)
      } else if (!this.touches.has(e.pointerId)) return
      if (!action || this.touches.get(e.pointerId) === action) return
      this.touches.set(e.pointerId, action)
      this.latch[this.role || this.focus][action] = true
      this.paint()
    }
    pad.addEventListener('pointerdown', touch)
    pad.addEventListener('pointermove', touch)
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      pad.addEventListener(name, (e) => {
        if (this.touches.delete(e.pointerId)) this.paint()
      })
    pad.addEventListener('contextmenu', (e) => e.preventDefault())
  }
  private paint() {
    document
      .querySelectorAll<HTMLElement>('[data-key]')
      .forEach((el) => el.classList.toggle('down', this.keys.has(el.dataset.key!)))
    const actions = [...this.touches.values()]
    document
      .querySelectorAll<HTMLElement>('[data-move]')
      .forEach((el) => el.classList.toggle('down', actions.includes(el.dataset.move as keyof Controls)))
  }
  shift(hero: Hero) {
    if (this.enabled()) this.latch[hero].shift = true
  }
  release() {
    this.keys.clear()
    this.touches.clear()
    this.latch = { sun: {}, moon: {} }
    this.paint()
  }
  read() {
    const next = this.latch
    this.latch = { sun: {}, moon: {} }
    for (const key of this.keys) {
      const [h, k] = bindings[key]
      next[this.role || h][k] = true
    }
    for (const k of this.touches.values()) next[this.role || this.focus][k] = true
    return next
  }
}
