import { randomUUID } from 'node:crypto'
import type { Server } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { Redis } from 'ioredis'

// A confirmed handoff names exactly the lease the guest was warned about.
// A delayed confirmation must never displace a newer connection.
const claim = `
  local current = redis.call('get', KEYS[1])
  if current and current ~= ARGV[2] then return current end
  redis.call('set', KEYS[1], ARGV[1], 'EX', 18)
  if current then redis.call('publish', KEYS[1], 'moved:' .. current) end
  return ''
`
const releaseSeat = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    redis.call('del', KEYS[1])
    if ARGV[3] == '1' then redis.call('publish', ARGV[2], 'gone') end
  end
`
const deliver = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    redis.call('publish', ARGV[2], ARGV[3])
  end
`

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
  const occupants = new Map<string, { ws: WebSocket; lease: string }>()
  let pub: Redis | undefined
  let sub: Redis | undefined
  const send = (ws: WebSocket | undefined, data: string) => {
    if (ws?.readyState === WebSocket.OPEN && ws.bufferedAmount < 131072) ws.send(data)
  }
  wss.on('connection', (ws) => {
    const lease = randomUUID()
    let key = '',
      peer = '',
      ready = false,
      alive = true
    function forward(data: string) {
      if (occupants.get(key)?.ws !== ws) return
      if (pub) void pub.eval(deliver, 1, key, lease, peer, data).catch(() => ws.terminate())
      else send(occupants.get(peer)?.ws, data)
    }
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
            if (!ok) ws.close(4004, 'Moved')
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
      if (occupants.get(key)?.ws !== ws) return
      occupants.delete(key)
      if (sub) void sub.unsubscribe(key).catch(() => {})
      if (pub) void pub.eval(releaseSeat, 1, key, lease, peer, ready ? '1' : '0').catch(() => {})
      else if (ready) send(occupants.get(peer)?.ws, 'gone')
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
        if (text[0] === '{') forward(text)
        return
      }
      const match = /^(sun|moon):([a-f0-9]{32})(?::([a-f0-9-]{36}))?$/.exec(text)
      if (key || !match || (match[3] && match[1] !== 'moon')) return ws.close(1008)
      const prefix = 'sunmoon:v1:' + match[2] + ':'
      key = prefix + match[1]
      peer = prefix + (match[1] === 'sun' ? 'moon' : 'sun')
      const replace = match[3] || ''
      try {
        if (url) {
          if (!pub || !sub) {
            pub = new Redis(url, { maxRetriesPerRequest: 1, connectTimeout: 4000 })
            sub = pub.duplicate()
            for (const conn of [pub, sub]) conn.on('error', () => {})
            sub.on('message', (channel, data) => {
              const current = occupants.get(channel)
              if (data.startsWith('moved:')) {
                if (current?.lease === data.slice(6)) current.ws.close(4004, 'Moved')
              } else send(current?.ws, data)
            })
          }
          const taken = await pub.eval(claim, 1, key, lease, replace)
          if (taken) return ws.close(4003, String(taken))
          if (ws.readyState !== WebSocket.OPEN) {
            await pub.eval(releaseSeat, 1, key, lease, peer, '0')
            return
          }
        }
        const previous = occupants.get(key)
        if (!url && previous && previous.lease !== replace) return ws.close(4003, previous.lease)
        occupants.set(key, { ws, lease })
        previous?.ws.close(4004, 'Moved')
        if (sub) await sub.subscribe(key)
        if (ws.readyState !== WebSocket.OPEN || occupants.get(key)?.ws !== ws) return
        ready = true
        send(ws, 'ready')
        forward('joined')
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
