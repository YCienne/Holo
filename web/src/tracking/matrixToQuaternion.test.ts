import { describe, expect, it } from 'vitest'
import { matrixToQuaternion } from './matrixToQuaternion'

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

function closeTo(actual: number[], expected: number[], epsilon = 1e-6) {
  expect(actual).toHaveLength(expected.length)
  actual.forEach((value, index) => {
    expect(Math.abs(value - expected[index])).toBeLessThan(epsilon)
  })
}

describe('matrixToQuaternion', () => {
  it('returns the identity quaternion for the identity matrix', () => {
    const result = matrixToQuaternion(IDENTITY)
    closeTo(result, [0, 0, 0, 1])
  })

  it('converts a 180-degree rotation about the Y axis', () => {
    // Column-major rotation-about-Y matrix with theta = 180 degrees.
    const data = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]
    const result = matrixToQuaternion(data)
    closeTo(result, [0, 1, 0, 0])
  })

  it('converts a 90-degree rotation about the Z axis', () => {
    // Column-major rotation-about-Z matrix with theta = 90 degrees.
    const data = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    const result = matrixToQuaternion(data)
    const sqrtHalf = Math.SQRT1_2
    closeTo(result, [0, 0, sqrtHalf, sqrtHalf])
  })
})
