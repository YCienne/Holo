import { expect, test } from '@playwright/test'

// The whole app with nothing replaced, including the tracking models. Needs a
// graphics card, so it runs by hand rather than on GitHub (call.spec.ts does).
//
// Phase 2's gate: two different browsers, each a stand-in for a different
// person's machine, join the same room and reach a connected call. Camera
// and microphone are Chrome's fake devices (see playwright.config.ts), so
// no real hardware is ever touched.
test('two browsers join the same room, connect and exchange voice and movement', async ({
  browser,
}) => {
  test.setTimeout(360_000) // longer than every wait below added together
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

    // Playback time only moves while the other browser's audio is arriving
    // and playing (the fake microphone beeps).
    for (const page of [pageA, pageB]) {
      await expect
        .poll(() => page.evaluate<number>("document.querySelector('audio').currentTime"), {
          timeout: 30_000,
        })
        .toBeGreaterThan(1)
    }

    // The counter shows pose frames received from the other browser, so
    // anything above 0 proves camera, tracking and the movement channel
    // all work together in that direction.
    // The long timeout is for the first detection: both browsers warm up
    // their models on the same machine, which can take around 30 seconds.
    for (const page of [pageA, pageB]) {
      await expect(page.locator('.frame-rate-counter')).toHaveText(/^[1-9]\d* fps$/, {
        timeout: 90_000,
      })
    }
  } finally {
    await contextA.close()
    await contextB.close()
  }
})
