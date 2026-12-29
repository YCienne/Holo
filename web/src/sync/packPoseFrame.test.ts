import { describe, expect, it } from 'vitest'
import type { PoseFrame } from '../shared'
import { packPoseFrame } from './packPoseFrame'

describe('packPoseFrame', () => {
  it('wraps a PoseFrame in a pose wire message', () => {
    const frame: PoseFrame = {
      seq: 7,
      t: 1234.5,
      head: [0, 0, 0, 1],
      face: { jawOpen: 0.5 },
      joints: { nose: { x: 0, y: 0, z: 0, visibility: 1 } },
    }

    const packed = packPoseFrame(frame)

    expect(JSON.parse(packed)).toEqual({ type: 'pose', ...frame })
  })
})
