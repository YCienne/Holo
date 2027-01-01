import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { TestNetwork } from './support/testNetwork.ts'
import type { Side } from './support/testNetwork.ts'

// What support/instrumentPage.js counted in the page.
interface CallReport {
  connections: number
  mediaKinds: string[]
  posesSent: number
  posesReceived: number
  voicePacketsReceived: number
}

const SUPPORT = join(import.meta.dirname, 'support')

function report(page: Page): Promise<CallReport> {
  return page.evaluate<CallReport>('window.holoTest.report()')
}

async function openPage(browser: Browser, network: TestNetwork, side: Side): Promise<Page> {
  const context = await browser.newContext({ permissions: ['camera', 'microphone'] })
  const page = await context.newPage()
  await page.addInitScript({ path: join(SUPPORT, 'instrumentPage.js') })
  await page.route(/detector\.worker/, (route) =>
    route.fulfill({ path: join(SUPPORT, 'fakeDetector.js'), contentType: 'text/javascript' }),
  )
  await network.connect(page, side)
  return page
}

type Counter = 'posesReceived' | 'voicePacketsReceived'

async function expectStillArriving(page: Page, counter: Counter): Promise<void> {
  const before = (await report(page))[counter]
  await expect
    .poll(async () => (await report(page))[counter], { timeout: 20_000 })
    .toBeGreaterThan(before + 10)
}

// Two real browsers hold a real call: signalling, WebRTC, voice and movement.
// Only the tracking models are replaced (see support/fakeDetector.js), as they
// need a graphics card. tracking.spec.ts covers those.
test('a call connects, keeps to the privacy rules, survives a lost network and ends', async ({
  browser,
}) => {
  test.setTimeout(180_000)
  const network = await TestNetwork.start()
  const a = await openPage(browser, network, 'a')
  const b = await openPage(browser, network, 'b')
  let code = ''

  try {
    await test.step('both people reach the call', async () => {
      await a.goto('/')
      await a.getByRole('button', { name: 'Start a call' }).click()
      code = (await a.locator('.waiting-screen__code').textContent()) ?? ''
      const link = await a.locator('.shareable-link__input').inputValue()
      await b.goto(link)
      for (const page of [a, b])
        await expect(page.getByText('Hang up')).toBeVisible({ timeout: 30_000 })
    })

    await test.step('voice and movement arrive on both sides', async () => {
      for (const page of [a, b]) {
        await expectStillArriving(page, 'voicePacketsReceived')
        await expectStillArriving(page, 'posesReceived')
      }
    })

    await test.step('a third person, joining by the code, is refused', async () => {
      const third = await (
        await browser.newContext({ permissions: ['camera', 'microphone'] })
      ).newPage()
      await third.goto('/')
      await third.getByLabel('Or join with a code').fill(code.toLowerCase())
      await third.getByRole('button', { name: 'Join' }).click()
      await expect(third.getByText('This room already has two people in it')).toBeVisible({
        timeout: 20_000,
      })
      await third.context().close()
      await expect(a.getByText('Hang up')).toBeVisible()
    })

    await test.step('hologram off stops sending at the source, but not the voice', async () => {
      await a.getByRole('button', { name: 'Turn hologram off' }).click()
      await expect(b.getByText('Hologram paused')).toBeVisible()
      const { posesSent } = await report(a)
      await expectStillArriving(b, 'voicePacketsReceived')
      await a.waitForTimeout(2000)
      expect((await report(a)).posesSent).toBe(posesSent)
    })

    await test.step('the call comes back over a new connection after the network is lost', async () => {
      network.cut()
      for (const page of [a, b])
        await expect(page.getByText('Reconnecting')).toBeVisible({ timeout: 20_000 })
      network.restore()
      for (const page of [a, b]) {
        await expect(page.getByText('Reconnecting')).toBeHidden({ timeout: 25_000 })
        await expect(page.getByText('Hang up')).toBeVisible()
        expect((await report(page)).connections).toBeGreaterThan(1)
        await expectStillArriving(page, 'voicePacketsReceived')
      }
      // The new connection must be told that the hologram is still off.
      await expect(b.getByText('Hologram paused')).toBeVisible()
    })

    await test.step('hologram on sends movement again', async () => {
      await a.getByRole('button', { name: 'Turn hologram on' }).click()
      await expect(b.getByText('Hologram paused')).toBeHidden()
      await expectStillArriving(b, 'posesReceived')
    })

    await test.step('no video was ever added to the call', async () => {
      for (const page of [a, b]) expect((await report(page)).mediaKinds).toEqual(['audio'])
    })

    await test.step('hanging up ends the call for both', async () => {
      await a.getByRole('button', { name: 'Hang up' }).click()
      await expect(a.getByText('You ended the call')).toBeVisible()
      await expect(b.getByText('The other person ended the call')).toBeVisible()
    })
  } finally {
    await a.context().close()
    await b.context().close()
    network.stop()
  }
})
