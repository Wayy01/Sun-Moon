import type { Controls, GameEvent, Hero } from './types'
import type { Snapshot } from './simulation'

export type Status = 'connecting' | 'waiting' | 'connected' | 'offline' | 'full'
export type Command = 'pause' | 'resume' | 'restart'
export interface Update {
  kind: 'snapshot'
  frame: Snapshot
  events: GameEvent[]
  level: number
  round: number
  ack: number
  paused: boolean
  outfit: number
  started: boolean
}
export interface Move {
  kind: 'move'
  n: number
  keys: Controls
}
export type Message =
  Move | Update | { kind: 'command'; command: Command } | { kind: 'outfit'; outfit: number }

export const code = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, '0')).join('')
export function invitation() {
  const m = /^#join=([a-f0-9]{32})$/.exec(location.hash)
  return m ? { role: (history.state?.sunRoom === m[1] ? 'sun' : 'moon') as Hero, id: m[1] } : null
}

export class Room {
  private ws?: WebSocket
  private timer = 0
  private heartbeat = 0
  private last = 0
  private tries = 0
  private closed = false
  private paired = false
  status: Status = 'connecting'
  delay = 0
  constructor(
    readonly role: Hero,
    readonly id: string,
    private change: (status: Status) => void,
    private message: (data: Message) => void,
  ) {
    // Copying the address bar should also give the partner a Moon link.
    // Only the creating tab's history entry marks it as the Sun seat.
    history.replaceState(role === 'sun' ? { sunRoom: id } : null, '', '#join=' + id)
    this.connect()
    window.addEventListener('online', this.rejoin)
    window.addEventListener('pageshow', this.rejoin)
  }
  private set(status: Status) {
    if (this.status === status) return
    this.status = status
    this.change(status)
  }
  private rejoin = () => {
    if (this.ws?.readyState === WebSocket.CLOSED && this.status !== 'full') this.connect()
  }
  private connect() {
    if (this.closed) return
    clearTimeout(this.timer)
    let ready = false
    const socket = (this.ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/room',
    ))
    this.last = performance.now()
    socket.onopen = () => socket.send(this.role + ':' + this.id)
    socket.onmessage = (e) => {
      const now = performance.now()
      if (e.data === 'ready') {
        ready = true
        this.tries = 0
        this.set('waiting')
        this.send({ kind: 'hello' })
      } else if (e.data === 'gone') this.set('waiting')
      else if (e.data === 'joined') this.send({ kind: 'hello' })
      else {
        let m
        try {
          m = JSON.parse(e.data)
        } catch {
          return
        }
        if (!m?.kind) return
        this.last = now
        if (m.kind === 'cycle') {
          socket.close(1000)
          return
        }
        if (m.kind === 'ping') this.send({ kind: 'pong', at: m.at })
        if (m.kind === 'pong') {
          const ms = Math.max(0, Math.min(500, now - m.at))
          this.delay = this.delay ? this.delay * 0.65 + ms * 0.35 : ms
        }
        if (this.status !== 'connected') {
          this.paired = true
          this.set('connected')
          this.send({ kind: 'ping', at: now })
        }
        if (m.kind === 'hello') this.send({ kind: 'ping', at: now })
        if (['move', 'snapshot', 'outfit', 'command'].includes(m.kind)) this.message(m)
      }
    }
    this.heartbeat = window.setInterval(() => {
      const now = performance.now()
      if ((this.status === 'connected' && now - this.last > 5500) || (!ready && now - this.last > 8500))
        socket.close()
      else if (ready) this.send({ kind: 'ping', at: now })
    }, 1200)
    // Yield the seat cleanly before a five-minute function timeout. The
    // session survives on the host, including stars, switches and checkpoint.
    const rotate = window.setTimeout(() => {
      if (this.status === 'connected') this.send({ kind: 'cycle' })
      socket.close(1000)
    }, 270000)
    socket.onclose = (e) => {
      clearTimeout(rotate)
      clearInterval(this.heartbeat)
      if (this.closed) return
      this.tries++
      if (e.code === 4003 && this.tries >= (this.paired ? 12 : 3)) {
        this.set('full')
        return
      }
      this.set('offline')
      this.timer = window.setTimeout(
        () => this.connect(),
        Math.min(3000, 200 * Math.pow(1.8, this.tries)),
      )
    }
  }
  send(m: Message | { kind: 'hello' | 'ping' | 'pong' | 'cycle'; at?: number }) {
    if (this.ws?.readyState !== WebSocket.OPEN) return
    if (this.ws.bufferedAmount > 80000) {
      this.ws.close()
      return
    }
    this.ws.send(JSON.stringify(m))
  }
  close() {
    this.closed = true
    window.removeEventListener('online', this.rejoin)
    window.removeEventListener('pageshow', this.rejoin)
    clearInterval(this.heartbeat)
    clearTimeout(this.timer)
    this.ws?.close()
    history.replaceState(null, '', location.pathname + location.search)
  }
}
