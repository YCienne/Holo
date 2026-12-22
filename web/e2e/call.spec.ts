import { expect, test } from '@playwright/test'

// Phase 2's gate: two different browsers, each a stand-in for a different
// person's machine, join the same room and reach a connected call. Camera
// and microphone are Chrome's fake devices (see playwright.config.ts), so
// no real hardware is ever touched.
test('two browsers join the same room and connect', async ({ browser }) => {
  const contextA = await browser.newContext({ permissions: ['camera', 'microphone'] })
  const contextB = await browser.newContext({ permissions: ['camera', 'microphone'] })

  try {
    const pageA = await contextA.newPage()
    const pageB = await contextB.newPage()

    await pageA.goto('/')
    await pageA.getByRole('button', { name: 'Start a call' }).click()
    await expect(pageA.getByText('Waiting for the other person to join...')).toBeVisible()

    const link = await pageA.locator('.shareable-link__input').inputValue()
    await pageB.goto(link)

    await expect(pageA.getByText('Hang up')).toBeVisible({ timeout: 30_000 })
    await expect(pageB.getByText('Hang up')).toBeVisible({ timeout: 30_000 })
  } finally {
    await contextA.close()
    await contextB.close()
  }
})
