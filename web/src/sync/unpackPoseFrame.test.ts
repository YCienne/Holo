import { describe, expect, it } from 'vitest'
import type { PoseFrame } from '../shared'
import { packPoseFrame } from './packPoseFrame'
import { unpackPoseFrame } from './unpackPoseFrame'

const VALID_FRAME: PoseFrame = {
  seq: 1,
  t: 100,
  head: [0, 0, 0, 1],
  face: { jawOpen: 0.5 },
  joints: { nose: { x: 0.1, y: 0.2, z: 0.3, visibility: 0.9 } },
}

describe('unpackPoseFrame', () => {
  it('round-trips a frame packed by packPoseFrame', () => {
    expect(unpackPoseFrame(packPoseFrame(VALID_FRAME))).toEqual(VALID_FRAME)
  })

  it('drops non-JSON input', () => {
    expect(unpackPoseFrame('not json')).toBeNull()
  })

  it('drops a message with the wrong type', () => {
    const raw = JSON.stringify({ type: 'not-pose', ...VALID_FRAME })
    expect(unpackPoseFrame(raw)).toBeNull()
  })

  it('drops a message missing seq or t', () => {
    const withoutSeq: Record<string, unknown> = { type: 'pose', ...VALID_FRAME }
    delete withoutSeq.seq
    expect(unpackPoseFrame(JSON.stringify(withoutSeq))).toBeNull()
  })

  it('drops a message whose head is not a 4-number tuple', () => {
    const raw = JSON.stringify({ type: 'pose', ...VALID_FRAME, head: [0, 0, 0] })
    expect(unpackPoseFrame(raw)).toBeNull()
  })

  it('drops a message whose face values are not numbers', () => {
    const raw = JSON.stringify({ type: 'pose', ...VALID_FRAME, face: { jawOpen: 'wide' } })
    expect(unpackPoseFrame(raw)).toBeNull()
  })

  it('drops a message with a malformed joint', () => {
    const raw = JSON.stringify({
      type: 'pose',
      ...VALID_FRAME,
      joints: { nose: { x: 0.1, y: 0.2 } },
    })
    expect(unpackPoseFrame(raw)).toBeNull()
  })

  it('drops a message with a joint name outside the known set', () => {
    const raw = JSON.stringify({
      type: 'pose',
      ...VALID_FRAME,
      joints: { leftPinkyTip: { x: 0.1, y: 0.2, z: 0.3, visibility: 0.9 } },
    })
    expect(unpackPoseFrame(raw)).toBeNull()
  })
})
