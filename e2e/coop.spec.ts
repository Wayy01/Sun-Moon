import { test, expect, type Browser, type Page } from '@playwright/test'
import type { Update } from '../src/game/room'

const phone = { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }
const desktop = { viewport: { width: 1280, height: 720 } }
const errors: string[] = []
async function player(browser: Browser, mobile: boolean) {
  const page = await browser.newPage(mobile ? phone : desktop)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  return page
}
async function invite(sun: Page, moon: Page) {
  await sun.goto('/')
  await sun.locator('#stage[data-paused]').waitFor()
  await sun.locator('#invite').click()
  const link = sun.getByRole('textbox', { name: 'Invitation link' })
  await expect(link).toHaveValue(/#join=[0-9a-f]{32}$/)
  const id = new URL(await link.inputValue()).hash
  await sun.getByRole('button', { name: 'Close', exact: true }).click()
  await moon.goto('/' + id)
  await moon.getByRole('button', { name: 'Join as Moon' }).click()
  for (const [p, h] of [
    [sun, 'sun'],
    [moon, 'moon'],
  ] as const) {
    await expect(p.locator('body')).toHaveAttribute('data-hero', h)
    await expect(p.locator('#invite')).toHaveText('In room')
    await expect(p.locator('dialog')).not.toBeVisible()
    await p.locator('#stage[data-paused]').waitFor()
    await expect(p.locator('#loading')).toBeHidden()
  }
}
test.beforeEach(() => {
  errors.length = 0
})
test.afterEach(() => {
  expect(errors).toEqual([])
})

for (const [label, hostPhone, guestPhone] of [
  ['two PCs', false, false],
  ['PC to phone', false, true],
  ['two phones', true, true],
  ['phone to PC', true, false],
] as const) {
  test(label + ' · room, phase ownership, pause and reconnect', async ({ browser }) => {
    const sun = await player(browser, hostPhone),
      moon = await player(browser, guestPhone)
    try {
      await invite(sun, moon)
      if (guestPhone) await moon.locator('[data-move=shift]').tap()
      else await moon.keyboard.press('ArrowDown')
      await expect(sun.locator('body')).toHaveAttribute('data-phase', 'night')
      await expect(moon.locator('body')).toHaveAttribute('data-phase', 'night')
      await moon.locator('#pause').click()
      await expect(sun.locator('#stage')).toHaveAttribute('data-paused', 'true')
      await moon.getByRole('button', { name: 'Resume' }).click()
      await expect(sun.locator('#stage')).toHaveAttribute('data-paused', 'false')
      await moon.reload()
      await expect(moon.locator('#invite')).toHaveText('In room')
      await expect(moon.locator('body')).toHaveAttribute('data-phase', 'night')
      if (hostPhone) await sun.locator('[data-move=shift]').tap()
      else await sun.keyboard.press('s')
      await expect(moon.locator('body')).toHaveAttribute('data-phase', 'day')
      await sun.locator('#pause').click()
      await expect(moon.locator('#stage')).toHaveAttribute('data-paused', 'true')
      await sun.getByRole('button', { name: 'Restart', exact: true }).click()
      await expect(moon.locator('time')).toHaveText('0:00')
      await expect(moon.locator('#stage')).toHaveAttribute('data-paused', 'false')
      await moon.locator('#invite').click()
      await moon.getByRole('button', { name: 'Leave room' }).click()
      await expect(sun.getByText('Reconnecting…')).toBeVisible()
      await sun.getByRole('button', { name: 'Leave room' }).click()
      await expect(sun.locator('#invite')).toHaveText('Invite')
    } finally {
      await sun.close()
      await moon.close()
    }
  })
}

test('an open invite does not take Moon, and a confirmed device switch keeps the game', async ({
  browser,
}) => {
  test.setTimeout(65000)
  const sun = await player(browser, false)
  const first = await player(browser, false)
  const phone = await player(browser, true)
  try {
    await sun.goto('/')
    await sun.locator('#invite').click()
    const link = sun.getByRole('textbox', { name: 'Invitation link' })
    await expect(link).toHaveValue(/#join=[0-9a-f]{32}$/)
    const url = '/' + new URL(await link.inputValue()).hash
    let connections = 0
    first.on('websocket', () => connections++)
    await first.goto(url)
    await expect(first.getByRole('button', { name: 'Join as Moon' })).toBeVisible()
    await phone.goto(url)
    await phone.getByRole('button', { name: 'Join as Moon' }).tap()
    await expect(phone.locator('#invite')).toHaveText('In room')
    await expect(sun.locator('dialog')).toBeHidden()
    expect(connections).toBe(0)
    await phone.locator('[data-move=shift]').tap()
    await expect(sun.locator('body')).toHaveAttribute('data-phase', 'night')

    await first.getByRole('button', { name: 'Join as Moon' }).click()
    const transfer = first.getByRole('button', { name: 'Play here instead' })
    await expect(transfer).toBeVisible({ timeout: 15000 })
    await expect(phone.locator('#invite')).toHaveText('In room')
    await transfer.click()
    await expect(first.locator('#invite')).toHaveText('In room')
    await expect(phone.getByText('Moon moved')).toBeVisible()
    await expect(first.locator('body')).toHaveAttribute('data-phase', 'night')
    await sun.keyboard.press('s')
    await expect(first.locator('body')).toHaveAttribute('data-phase', 'day')
    await phone.reload()
    await expect(phone.getByRole('button', { name: 'Join as Moon' })).toBeVisible()
    await first.keyboard.press('ArrowDown')
    await expect(sun.locator('body')).toHaveAttribute('data-phase', 'night')
  } finally {
    await first.close()
    await phone.close()
    await sun.close()
  }
})

test('simultaneous movement and jump on a rotating phone', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'CDP multi-touch driver')
  const sun = await player(browser, false),
    moon = await player(browser, true)
  const states: Update[] = []
  await sun.exposeFunction('recordSnapshot', (message: string) => states.push(JSON.parse(message)))
  await sun.addInitScript(() => {
    const send = RTCDataChannel.prototype.send
    RTCDataChannel.prototype.send = function (data) {
      if (typeof data === 'string' && data.startsWith('{"kind":"snapshot"'))
        (
          window as Window & typeof globalThis & { recordSnapshot: (data: string) => void }
        ).recordSnapshot(data)
      return Reflect.apply(send, this, [data])
    }
  })
  sun.on('websocket', (ws) => {
    ws.on('framesent', ({ payload }) => {
      if (String(payload).startsWith('{"kind":"snapshot"')) states.push(JSON.parse(String(payload)))
    })
  })
  try {
    await invite(sun, moon)
    const cdp = await moon.context().newCDPSession(moon)
    const points = await Promise.all(
      ['right', 'jump'].map(async (direction, id) => {
        const b = (await moon.locator('[data-move=' + direction + ']').boundingBox())!
        return { x: b.x + b.width / 2, y: b.y + b.height / 2, id }
      }),
    )
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
    await expect
      .poll(() =>
        states.some((m) => m.frame.state.players.moon.x > 225 && m.frame.state.players.moon.y < 495),
      )
      .toBeTruthy()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await moon.setViewportSize({ width: 844, height: 390 })
    await expect(moon.locator('#pad .down')).toHaveCount(0)
    await moon.locator('[data-move=shift]').tap()
    await expect(sun.locator('body')).toHaveAttribute('data-phase', 'night')
    await expect.poll(() => states.at(-1)?.frame.state.players.moon.vx).toBe(0)
  } finally {
    await sun.close()
    await moon.close()
  }
})

test('a narrow phone can swap characters, inspect the map, and close a landscape menu', async ({
  browser,
}) => {
  const p = await player(browser, true)
  try {
    await p.setViewportSize({ width: 320, height: 568 })
    await p.goto('/')
    await p.locator('#stage[data-paused]').waitFor()
    await p.locator('#switch').tap()
    await expect(p.locator('body')).toHaveAttribute('data-hero', 'moon')
    await p.locator('#view').tap()
    await p.locator('#map').tap()
    await p.getByRole('button', { name: 'Next world' }).tap()
    await expect(p.getByText('Amber Ruins')).toBeVisible()
    await expect(p.locator('.level:disabled')).toHaveCount(5)
    await p.locator('.close').tap()
    await p.setViewportSize({ width: 667, height: 375 })
    await p.locator('#pause').tap()
    await p.getByRole('button', { name: 'Outfits' }).tap()
    await expect(p.locator('.costume')).toHaveCount(6)
    await p.locator('.close').tap()
    await p.locator('[data-move=shift]').tap()
    await expect(p.locator('body')).toHaveAttribute('data-phase', 'night')
  } finally {
    await p.close()
  }
})

// Keep the two page clocks independent to exercise the actual network boundary.
// Only key events and elapsed time drive the game. No state is injected.
test('two browsers collect three stars, exit, unlock an outfit and travel together', async ({
  browser,
}) => {
  test.setTimeout(100000)
  const sun = await player(browser, false),
    moon = await player(browser, false)
  const start = new Date('2026-01-05T00:00:00Z')
  for (const p of [sun, moon]) await p.clock.install({ time: start })
  try {
    await invite(sun, moon)
    for (const p of [sun, moon])
      await p.clock.pauseAt(new Date((await p.evaluate(() => Date.now())) + 450))
    let last = ''
    async function run(ms: number, keys = '') {
      for (const [id, k, p] of [
        ['d', 'd', sun],
        ['w', 'w', sun],
        ['r', 'ArrowRight', moon],
        ['u', 'ArrowUp', moon],
        ['n', 'ArrowDown', moon],
      ] as const) {
        if (last.includes(id) !== keys.includes(id))
          await p.keyboard[keys.includes(id) ? 'down' : 'up'](k)
      }
      last = keys
      await moon.clock.fastForward(32)
      await moon.waitForTimeout(35)
      while (ms > 0) {
        const t = Math.min(ms, 80)
        await sun.clock.fastForward(t)
        ms -= t
      }
    }
    const move = async (ms: number) => {
      await run(ms, 'dr')
      await run(200)
    }
    const jump = async (ms: number) => {
      await run(ms, 'drwu')
      await run(900 - ms, 'wu')
      await run(130)
    }
    await run(304, 'd')
    await move(288)
    await jump(640)
    await move(208)
    await jump(592)
    await move(352)
    await run(80, 'n')
    await jump(576)
    await move(192)
    await jump(592)
    await sun.clock.fastForward(1100)
    await moon.clock.fastForward(1100)
    for (const p of [sun, moon]) {
      await expect(p.locator('dialog')).toContainText('Level complete!')
      await expect(p.locator('dialog .filled')).toHaveCount(3)
      await expect(p.locator('dialog')).toContainText('Trailblazer outfit unlocked')
    }
    await sun.getByRole('button', { name: 'Next level' }).click({ force: true })
    for (const p of [sun, moon]) {
      await expect(p.locator('#map')).toContainText('Thornsong')
      await expect(p.locator('#loading')).toBeHidden()
    }
  } finally {
    await sun.close()
    await moon.close()
  }
})
