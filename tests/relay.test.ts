import { afterEach, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { WebSocket } from 'ws'
import { attachRelay } from '../server/relay'

const servers: Server[] = []
const clients: WebSocket[] = []
async function listen(redis = '') {
  const server = createServer()
  servers.push(server)
  attachRelay(server, redis)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error()
  return 'ws://127.0.0.1:' + address.port + '/api/room'
}
function dial(url: string, role: string, key: string) {
  const socket = new WebSocket(url)
  clients.push(socket)
  socket.once('open', () => socket.send(role + ':' + key))
  return socket
}
const read = (socket: WebSocket) => once(socket, 'message').then(([m]) => m.toString())

afterEach(async () => {
  for (const socket of clients.splice(0)) socket.terminate()
  await Promise.all(
    servers.splice(0).map((server) => new Promise<void>((done) => server.close(() => done()))),
  )
})

async function pair(a: string, b: string) {
  const key = randomBytes(16).toString('hex')
  const sun = dial(a, 'sun', key)
  expect(await read(sun)).toBe('ready')
  const joined = read(sun)
  const moon = dial(b, 'moon', key)
  expect(await read(moon)).toBe('ready')
  expect(await joined).toBe('joined')
  const attempt = dial(a, 'moon', key)
  expect((await once(attempt, 'close'))[0]).toBe(4003)
  const input = read(sun)
  moon.send('{"kind":"move"}')
  expect(await input).toBe('{"kind":"move"}')
  const snapshot = read(moon)
  sun.send('{"kind":"snapshot"}')
  expect(await snapshot).toBe('{"kind":"snapshot"}')
  const gone = read(sun)
  moon.close()
  expect(await gone).toBe('gone')
  const newMoon = dial(b, 'moon', key)
  expect(await read(newMoon)).toBe('ready')
}
it('reserves two seats, carries frames both ways and releases a disconnected player', async () => {
  const url = await listen()
  await pair(url, url)
})
it('refuses an invalid room', async () => {
  const socket = dial(await listen(), 'moon', 'abc')
  expect((await once(socket, 'close'))[0]).toBe(1008)
})
it.runIf(process.env.TEST_REDIS_URL)(
  'bridges two independent function instances via Redis',
  async () => {
    await pair(await listen(process.env.TEST_REDIS_URL), await listen(process.env.TEST_REDIS_URL))
  },
)
