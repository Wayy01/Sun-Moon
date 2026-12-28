import { createServer } from 'node:http'
import { attachRelay } from '../server/relay.js'

const server = createServer((_req, res) => res.writeHead(426).end('WebSocket required'))
attachRelay(server)
export default server
