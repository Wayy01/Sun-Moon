import type { GameEvent } from './types'
type Clip = 'theme' | 'jump' | 'star' | 'shift'
export class Sound {
  private ctx?: AudioContext
  private master?: GainNode
  private music?: AudioBufferSourceNode
  private buffers = new Map<Clip, AudioBuffer>()
  private raw = new Map<Clip, Promise<ArrayBuffer>>()
  enabled = true
  constructor() {
    for (const name of ['jump', 'star', 'shift', 'theme'] as const) {
      this.raw.set(
        name,
        fetch('/audio/' + name + '.mp3')
          .then((r) => r.arrayBuffer())
          .catch(() => new ArrayBuffer(0)),
      )
    }
  }
  toggle(enabled: boolean) {
    this.enabled = enabled
    if (enabled) this.unlock()
    if (this.master) this.master.gain.value = enabled ? 1 : 0
  }
  unlock() {
    if (!this.enabled || !window.AudioContext) return
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      this.master = ctx.createGain()
      this.master.connect(ctx.destination)
      this.raw.forEach(async (data, name) => {
        try {
          this.buffers.set(name, await ctx.decodeAudioData(await data))
          if (name === 'theme') this.music = this.play('theme', 0.26, 1)
        } catch {
          /* Play remains available if the browser has no MP3 decoder. */
        }
      })
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
  }
  suspend() {
    void this.ctx?.suspend().catch(() => {})
  }
  private play(name: Clip, gain: number, rate: number) {
    const buffer = this.buffers.get(name),
      ctx = this.ctx
    if (!buffer || !ctx || !this.master) return
    const src = ctx.createBufferSource(),
      volume = ctx.createGain()
    src.buffer = buffer
    src.loop = name === 'theme'
    src.playbackRate.value = rate
    src.connect(volume)
    volume.gain.value = gain
    volume.connect(this.master)
    src.start()
    return src
  }
  event(e: GameEvent) {
    if (e.type === 'shift' && this.music)
      this.music.playbackRate.setTargetAtTime(e.hero === 'moon' ? 0.89 : 1, this.ctx!.currentTime, 0.5)
    if (!this.enabled) return
    switch (e.type) {
      case 'jump':
      case 'doubleJump':
        this.play('jump', 0.31, e.hero === 'moon' ? 1.23 : 0.99)
        break
      case 'star':
      case 'plate':
        this.play('star', 0.57, e.type === 'plate' ? 0.7 : 1)
        break
      case 'gate':
      case 'checkpoint':
      case 'complete':
        this.play('star', 0.65, 1.28)
        this.play('shift', 2.5, 0.82)
        break
      case 'shift':
        this.play('shift', 2.5, e.hero === 'moon' ? 0.82 : 1.11)
        break
      case 'death':
        this.play('jump', 0.4, 0.47)
        break
    }
  }
}
