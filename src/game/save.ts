import { levels } from '../levels'
import type { Pair } from './types'

const key = 'sunmoon.progress.v1'

export class Progress {
  unlocked = 0
  current = 0
  records = levels.map(() => 0)
  times = levels.map(() => 0)
  outfits: Pair<number> = { sun: 0, moon: 0 }
  sound = true

  constructor() {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null')
      if (
        !saved ||
        !levels[saved.current] ||
        !levels[saved.unlocked] ||
        !Array.isArray(saved.records) ||
        !Array.isArray(saved.times) ||
        saved.records.length !== levels.length ||
        saved.times.length !== levels.length ||
        !Number.isInteger(saved.outfits?.sun) ||
        !Number.isInteger(saved.outfits?.moon)
      )
        return
      this.current = saved.current
      this.unlocked = saved.unlocked
      this.records = saved.records
      this.times = saved.times
      this.outfits = saved.outfits
      this.sound = saved.sound
    } catch {
      /* Private browsing can block persistent storage. */
    }
  }
  get total() {
    return this.records.reduce((a, b) => a + b, 0)
  }
  complete(index: number, stars: number, time: number) {
    this.records[index] = Math.max(this.records[index], stars)
    this.times[index] = Math.min(this.times[index] || Infinity, time)
    this.unlocked = Math.max(this.unlocked, Math.min(levels.length - 1, index + 1))
    this.store()
  }
  store() {
    try {
      localStorage.setItem(key, JSON.stringify(this))
    } catch {
      /* session-only */
    }
  }
}
