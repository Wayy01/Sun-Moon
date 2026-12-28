import { direct } from './direct'
import type { Controls, GameEvent, Hero } from './types'
import type { Snapshot } from './simulation'

export type Status =
  'connecting' | 'waiting' | 'connected' | 'offline' | 'invited' | 'occupied' | 'moved'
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

export interface Transport {
  send(data: string): void
  close(): void
}
export interface TransportEvents {
  receive(data: string): void
  end(reason?: 'occupied' | 'moved', occupant?: string): void
}

function relay(role: Hero, id: string, replace: string, events: TransportEvents): Transport {
  const socket = new WebSocket(
    (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/room',
  )
  socket.onopen = () => socket.send(role + ':' + id + (replace ? ':' + replace : ''))
  socket.onmessage = (e) => events.receive(e.data)
  socket.onclose = (e) => {
    if (e.code === 4003) events.end('occupied', e.reason)
    else if (e.code === 4004) events.end('moved')
    else events.end()
  }
  return {
    send(data) {
      if (socket.readyState !== WebSocket.OPEN) return
      if (socket.bufferedAmount > 80000) return socket.close()
      socket.send(data)
    },
    close() {
      socket.close(1000)
    },
  }
}

// Vite serves the in-process relay locally. Production defaults to browser-to-
// browser play unless the deployment has a shared Redis relay configured.
const useRelay = import.meta.env.DEV || import.meta.env.SHARED_RELAY

export class Room {
  private transport?: Transport
  private timer = 0
  private heartbeat = 0
  private rotate = 0
  private last = 0
  private tries = 0
  private paired = false
  private occupant = ''
  private guestId = code()
  status: Status = 'connecting'
  delay = 0
  constructor(
    readonly role: Hero,
    readonly id: string,
    private change: (status: Status) => void,
    private message: (data: Message) => void,
  ) {
    // A link preview, prerender or in-app browser must never occupy Moon.
    // Only a reload of a tab which already joined may reconnect on its own.
    if (role === 'sun') {
      this.paired = history.state?.sunRoom === id
      history.replaceState({ sunRoom: id }, '', '#join=' + id)
      this.connect()
    } else if (history.state?.moonRoom === id && history.state.guestId) {
      this.guestId = history.state.guestId
      this.paired = true
      this.connect()
    } else this.status = 'invited'
    window.addEventListener('online', this.rejoin)
    window.addEventListener('pageshow', this.rejoin)
  }
  join() {
    if (this.role !== 'moon' || (this.status !== 'invited' && this.status !== 'occupied')) return
    const replace = this.occupant
    this.occupant = ''
    this.tries = 0
    this.set('connecting')
    this.connect(replace)
  }
  private set(status: Status) {
    if (this.status === status) return
    this.status = status
    this.change(status)
  }
  private rejoin = () => {
    if (this.status === 'offline' && !this.transport) this.connect()
  }
  private stop() {
    clearTimeout(this.timer)
    clearTimeout(this.rotate)
    clearInterval(this.heartbeat)
    const old = this.transport
    this.transport = undefined
    old?.close()
  }
  private connect(replace = '') {
    clearTimeout(this.timer)
    let ready = false
    this.last = performance.now()
    const events: TransportEvents = {
      end: (reason, occupant) => {
        if (this.transport !== transport) return
        this.stop()
        this.tries++
        // A relay lease may take 18 seconds to expire after an abrupt reload.
        // A direct guest is told about conflicts by the live host itself.
        const attempts = !useRelay && this.role === 'moon' ? 1 : this.paired ? 10 : 2
        if (reason === 'moved' || (reason === 'occupied' && this.tries >= attempts)) {
          this.occupant = occupant || ''
          this.paired = false
          history.replaceState(null, '')
          this.set(reason)
          return
        }
        this.set('offline')
        this.timer = window.setTimeout(
          () => this.connect(),
          Math.min(3000, 200 * Math.pow(1.8, this.tries)),
        )
      },
      receive: (data) => {
        if (this.transport !== transport) return
        if (data === 'ready') {
          ready = true
          this.tries = 0
          this.set('waiting')
          this.send({ kind: 'hello' })
        } else if (data === 'gone') this.set('waiting')
        else if (data === 'joined') {
          this.set('waiting')
          this.send({ kind: 'hello' })
        } else this.receive(data)
      },
    }
    const transport: Transport = (this.transport = useRelay
      ? relay(this.role, this.id, replace, events)
      : direct(this.role, this.id, this.guestId, replace, events))
    this.heartbeat = window.setInterval(() => {
      const now = performance.now()
      if ((this.status === 'connected' && now - this.last > 5500) || (!ready && now - this.last > 15500))
        events.end()
      else if (ready) this.send({ kind: 'ping', at: now })
    }, 1200)
    if (useRelay) {
      // Yield the socket before a five-minute function timeout.
      this.rotate = window.setTimeout(() => {
        if (this.status === 'connected') this.send({ kind: 'cycle' })
        events.end()
      }, 270000)
    }
  }
  private receive(data: string) {
    let m
    try {
      m = JSON.parse(data)
    } catch {
      return
    }
    if (!m?.kind) return
    const now = (this.last = performance.now())
    if (m.kind === 'cycle' && useRelay) {
      this.stop()
      this.set('offline')
      this.timer = window.setTimeout(this.rejoin, 250)
      return
    }
    if (m.kind === 'ping') this.send({ kind: 'pong', at: m.at })
    if (m.kind === 'pong') {
      const ms = Math.max(0, Math.min(500, now - m.at))
      this.delay = this.delay ? this.delay * 0.65 + ms * 0.35 : ms
    }
    if (this.status !== 'connected') {
      this.paired = true
      if (this.role === 'moon') history.replaceState({ moonRoom: this.id, guestId: this.guestId }, '')
      this.set('connected')
      this.send({ kind: 'ping', at: now })
    }
    if (m.kind === 'hello') this.send({ kind: 'ping', at: now })
    if (['move', 'snapshot', 'outfit', 'command'].includes(m.kind)) this.message(m)
  }
  send(m: Message | { kind: 'hello' | 'ping' | 'pong' | 'cycle'; at?: number }) {
    this.transport?.send(JSON.stringify(m))
  }
  close() {
    window.removeEventListener('online', this.rejoin)
    window.removeEventListener('pageshow', this.rejoin)
    this.stop()
    history.replaceState(null, '', location.pathname + location.search)
  }
}
