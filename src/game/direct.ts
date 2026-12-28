import type { DataConnection, Peer } from 'peerjs'
import type { Hero } from './types'
import type { Transport, TransportEvents } from './room'

// The host owns the seat. Signaling only introduces the browsers, so two
// separate Vercel instances can serve the game without sharing a room table.
export function direct(
  role: Hero,
  id: string,
  guestId: string,
  replace: string,
  events: TransportEvents,
): Transport {
  const host = 'sun-moon-v1-' + id
  let peer: Peer | undefined
  let active: DataConnection | undefined
  let closed = false
  let signalingTimer = 0

  function retire(conn: DataConnection, reason: string) {
    conn.send(reason)
    // Let the ordered data channel deliver the explanation before closing.
    window.setTimeout(() => conn.close(), 500)
  }
  function watch(conn: DataConnection) {
    const timeout = window.setTimeout(() => conn.close(), 15000)
    conn.on('open', () => {
      clearTimeout(timeout)
      if (closed) return conn.close()
      if (role === 'moon') {
        active = conn
        return
      }
      if (active?.open) {
        if (
          active.metadata.guest !== conn.metadata.guest &&
          conn.metadata.replace !== active.connectionId
        ) {
          retire(conn, 'occupied:' + active.connectionId)
          return
        }
        retire(active, 'moved')
      }
      active = conn
      conn.send('ready')
      events.receive('joined')
    })
    conn.on('data', (data) => {
      if (closed || active !== conn || typeof data !== 'string' || data.length > 16384) return
      if (role === 'moon') {
        if (data.startsWith('occupied:')) return events.end('occupied', data.slice(9))
        if (data === 'moved') return events.end('moved')
        if (data === 'ready') return events.receive(data)
      }
      if (data.startsWith('{')) events.receive(data)
    })
    const lost = () => {
      clearTimeout(timeout)
      if (closed || active !== conn) return
      active = undefined
      if (role === 'moon' || !peer?.open) events.end()
      else events.receive('gone')
    }
    conn.on('close', lost)
    conn.on('error', () => {
      lost()
      conn.close()
    })
  }

  async function open() {
    const { Peer } = await import('peerjs')
    if (closed) return
    const guest = 'sun-moon-player-' + crypto.getRandomValues(new Uint32Array(4)).join('-')
    peer = new Peer(role === 'sun' ? host : guest, { secure: true })
    peer.on('open', () => {
      if (closed || active || !peer) return
      if (role === 'sun') events.receive('ready')
      else {
        watch(
          peer.connect(host, {
            reliable: true,
            serialization: 'raw',
            metadata: { guest: guestId, replace },
          }),
        )
      }
    })
    peer.on('connection', (conn) => {
      if (role !== 'sun' || !/^[0-9a-f]{32}$/.test(conn.metadata?.guest)) conn.close()
      else watch(conn)
    })
    peer.on('error', (error) => {
      if (closed || active?.open) return
      if (error.type === 'unavailable-id' && role === 'sun') events.end('occupied')
      else events.end()
    })
    peer.on('disconnected', () => {
      if (closed) return
      // Losing signaling does not interrupt an established WebRTC channel.
      if (!active?.open) return events.end()
      signalingTimer = window.setTimeout(() => {
        if (peer?.disconnected && !peer.destroyed) peer.reconnect()
      }, 1500)
    })
  }
  void open().catch(() => events.end())
  return {
    send(data) {
      if (!active?.open) return
      if (active.dataChannel.bufferedAmount > 80000) return events.end()
      active.send(data)
    },
    close() {
      closed = true
      clearTimeout(signalingTimer)
      peer?.destroy()
    },
  }
}
