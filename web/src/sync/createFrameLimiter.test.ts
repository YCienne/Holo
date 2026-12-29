import { describe, expect, it } from 'vitest'
import { createFrameLimiter } from './createFrameLimiter'

function countSent(frameTimes: number[]): number {
  return frameTimes.filter(createFrameLimiter(15)).length
}

function tenSecondsAt(fps: number, jitterMs = 0): number[] {
  // Alternating early and late frames, as a camera delivers them.
  return Array.from({ length: fps * 10 }, (_, i) => (i * 1000) / fps + (i % 2 === 0 ? jitterMs : -jitterMs))
}

describe('createFrameLimiter', () => {
  it.each([
    ['30 frames a second', tenSecondsAt(30)],
    ['30 uneven frames a second', tenSecondsAt(30, 5)],
    ['24 frames a second', tenSecondsAt(24)],
  ])('brings %s down to about 15', (_name, frameTimes) => {
    expect(countSent(frameTimes)).toBeGreaterThanOrEqual(147)
    expect(countSent(frameTimes)).toBeLessThanOrEqual(151)
  })

  it('sends every frame when they are already slower than the limit', () => {
    expect(countSent(tenSecondsAt(10))).toBe(100)
  })

  it('does not send a burst after a gap', () => {
    const shouldSend = createFrameLimiter(15)
    shouldSend(0)

    expect(shouldSend(5000)).toBe(true)
    expect(shouldSend(5033)).toBe(false)
  })
})
