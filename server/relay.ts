import { randomUUID } from 'node:crypto'
import type { Server } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { Redis } from 'ioredis'

// Each socket holds a short renewable lease on one character. In development the
// two ends share a process. On Vercel Redis routes across function instances.
export function attachRelay(server: Server, url = process.env.REDIS_URL) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16384, perMessageDeflate: false })
  server.on('upgrade', (req, socket, head) => {
    if (req.url?.split('?')[0] !== '/api/room') return
    if (
      req.headers.origin &&
      (!URL.canParse(req.headers.origin) || new URL(req.headers.origin).host !== req.headers.host)
    ) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  })
  const occupants = new Map<string, WebSocket>()
  let pub: Redis | undefined
  let sub: Redis | undefined
  const send = (ws: WebSocket | undefined, data: string) => {
    if (ws?.readyState === WebSocket.OPEN && ws.bufferedAmount < 131072) ws.send(data)
  }
  function sendTo(key: string, data: string) {
    if (pub) void pub.publish(key, data).catch(() => {})
    else send(occupants.get(key), data)
  }
  wss.on('connection', (ws) => {
    const lease = randomUUID()
    let key = '',
      peer = '',
      ready = false,
      alive = true
    let budget = 150,
      refill = Date.now()
    const keepalive = setInterval(() => {
      if (!ready || !alive) return ws.terminate()
      alive = false
      ws.ping()
      if (pub) {
        void pub
          .eval(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('expire', KEYS[1], 18) else return 0 end",
            1,
            key,
            lease,
          )
          .then((ok) => {
            if (!ok) ws.terminate()
          })
          .catch(() => ws.terminate())
      }
    }, 6000)
    keepalive.unref()
    ws.on('pong', () => {
      alive = true
    })
    ws.on('error', () => ws.terminate())
    function release() {
      if (occupants.get(key) !== ws) return
      occupants.delete(key)
      if (ready) sendTo(peer, 'gone')
      if (sub) void sub.unsubscribe(key).catch(() => {})
      if (pub)
        void pub
          .eval(
            "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end",
            1,
            key,
            lease,
          )
          .catch(() => {})
    }
    ws.on('close', () => {
      clearInterval(keepalive)
      release()
    })
    ws.on('message', async (raw) => {
      const now = Date.now()
      budget = Math.min(150, budget + (now - refill) * 0.1) - 1
      refill = now
      if (budget < 0) return ws.close(1008)
      const text = raw.toString()
      if (ready) {
        if (text[0] === '{') sendTo(peer, text)
        return
      }
      const match = /^(sun|moon):([a-f0-9]{32})$/.exec(text)
      if (key || !match) return ws.close(1008)
      const prefix = 'sunmoon:v1:' + match[2] + ':'
      key = prefix + match[1]
      peer = prefix + (match[1] === 'sun' ? 'moon' : 'sun')
      if (occupants.has(key)) return ws.close(4003, 'Taken')
      occupants.set(key, ws)
      try {
        if (url) {
          if (!pub || !sub) {
            pub = new Redis(url, { maxRetriesPerRequest: 1, connectTimeout: 4000 })
            sub = pub.duplicate()
            for (const conn of [pub, sub]) conn.on('error', () => {})
            sub.on('message', (channel, data) => send(occupants.get(channel), data))
          }
          const ok = await pub.set(key, lease, 'EX', 18, 'NX')
          if (!ok) return ws.close(4003, 'Taken')
          if (ws.readyState !== WebSocket.OPEN) return
          await sub.subscribe(key)
        }
        if (ws.readyState !== WebSocket.OPEN) return
        ready = true
        send(ws, 'ready')
        sendTo(peer, 'joined')
      } catch {
        ws.close(1011, 'Relay unavailable')
      }
    })
  })
  server.on('close', () => {
    pub?.disconnect()
    sub?.disconnect()
    wss.close()
  })
  return wss
}
