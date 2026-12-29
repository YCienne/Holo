import { describe, expect, it } from 'vitest'
import { Quaternion } from 'three'
import { computeIdleSpineRotation } from './idleLoop'

describe('computeIdleSpineRotation', () => {
  it('starts at rest (no rotation) at the beginning of the breath cycle', () => {
    expect(computeIdleSpineRotation(0).angleTo(new Quaternion())).toBeCloseTo(0, 5)
  })

  it('reaches its peak at a quarter of the way through the breath cycle', () => {
    const quarterCycleSeconds = 4 / 4 // BREATH_CYCLE_SECONDS / 4
    const rotation = computeIdleSpineRotation(quarterCycleSeconds)
    expect(rotation.angleTo(new Quaternion())).toBeCloseTo(0.02, 5)
  })

  it('returns to rest after a full breath cycle', () => {
    expect(computeIdleSpineRotation(4).angleTo(new Quaternion())).toBeCloseTo(0, 5)
  })
})
