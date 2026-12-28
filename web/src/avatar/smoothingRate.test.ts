import { describe, expect, it } from 'vitest'
import { smoothingAlpha } from './smoothingRate'

describe('smoothingAlpha', () => {
  it('matches the documented exponential-decay formula', () => {
    // Hand-derived from 1 - exp(-rate * delta), not by calling
    // smoothingAlpha itself -- a wrong formula in the implementation
    // (wrong sign, a linear rate*delta, an inverted exp, ...) would
    // still match a value computed by calling the same function.
    const rate = 20
    const delta = 1 / 60
    expect(smoothingAlpha(rate, delta)).toBeCloseTo(1 - Math.exp(-rate * delta), 10)
  })

  it('gives the same result over one full step as over two half-steps (frame-rate independence)', () => {
    // This is the actual property the fix exists for: whatever the
    // exact formula, closing the gap to a target over a given elapsed
    // time should not depend on how many renders that time was split
    // across. A delta-independent fraction (the bug this replaces)
    // would fail this: two 0.3 steps compound to ~0.51, not 0.3.
    const rate = 20
    const fullDelta = 1 / 30
    const halfDelta = fullDelta / 2

    let twoHalfSteps = 0
    twoHalfSteps += (1 - twoHalfSteps) * smoothingAlpha(rate, halfDelta)
    twoHalfSteps += (1 - twoHalfSteps) * smoothingAlpha(rate, halfDelta)

    const oneFullStep = (1 - 0) * smoothingAlpha(rate, fullDelta)

    expect(twoHalfSteps).toBeCloseTo(oneFullStep, 5)
  })

  it('returns 0 for no elapsed time (no movement toward the target)', () => {
    expect(smoothingAlpha(20, 0)).toBe(0)
  })

  it('approaches 1 as elapsed time grows (fully reaches the target)', () => {
    expect(smoothingAlpha(20, 1)).toBeGreaterThan(0.999)
    expect(smoothingAlpha(20, 1)).toBeLessThan(1)
  })
})
