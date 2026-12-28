import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import type { Server } from 'node:http'
import { attachRelay } from './server/relay.ts'
function rooms(server: ViteDevServer | PreviewServer) {
  if (server.httpServer) attachRelay(server.httpServer as Server)
  server.middlewares.use('/__lan', (_req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(server.resolvedUrls?.network[0] || ''))
  })
}
export default defineConfig({
  define: {
    'import.meta.env.SHARED_RELAY': JSON.stringify(
      Boolean(process.env.REDIS_URL || process.env.VITE_ROOM_TRANSPORT === 'relay'),
    ),
  },
  plugins: [{ name: 'sun-moon-rooms', configureServer: rooms, configurePreviewServer: rooms }],
  server: {
    port: 5274,
    strictPort: true,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.work/**'] },
  },
  preview: { port: 4274, strictPort: true },
})
