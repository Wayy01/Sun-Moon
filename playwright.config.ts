import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  timeout: 45000,
  expect: { timeout: 9000 },
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:4286', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4286',
    url: 'http://127.0.0.1:4286',
    timeout: 60000,
  },
})
