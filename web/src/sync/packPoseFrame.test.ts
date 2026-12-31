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

  it('rounds every number to the precision in docs/protocol.md', () => {
    const packed = packPoseFrame({
      seq: 1042,
      t: 34733.4499,
      head: [0.0212345678, -0.1123456789, 0.00004, 0.9934567891],
      face: { jawOpen: 0.4149999916553497, eyeBlinkLeft: 2.1345e-7 },
      joints: {
        leftElbow: { x: 0.2914567, y: -0.2235, z: 0.0506, visibility: 0.9345678 },
      },
    })

    expect(JSON.parse(packed)).toEqual({
      type: 'pose',
      seq: 1042,
      t: 34733.4,
      head: [0.0212, -0.1123, 0, 0.9935],
      face: { jawOpen: 0.41, eyeBlinkLeft: 0 },
      joints: { leftElbow: { x: 0.291, y: -0.223, z: 0.051, visibility: 0.93 } },
    })
  })

  it('leaves the frame it was given unrounded', () => {
    const frame: PoseFrame = {
      seq: 1,
      t: 10.123,
      head: [0.123456, 0, 0, 1],
      face: { jawOpen: 0.123 },
      joints: { nose: { x: 0.12345, y: 0, z: 0, visibility: 0.987 } },
    }
    const before = structuredClone(frame)

    packPoseFrame(frame)

    expect(frame).toEqual(before)
  })
})
