import { describe, expect, it } from 'vitest'
import type { Joint, PoseFrame } from '../shared'
import { interpolatePoseFrames } from './interpolatePoseFrames'

function joint(x: number, visibility = 1): Joint {
  return { x, y: 0, z: 0, visibility }
}

const HALF_TURN: PoseFrame['head'] = [0, Math.SQRT1_2, 0, Math.SQRT1_2] // 90 degrees about Y

const OLDER: PoseFrame = { seq: 1, t: 100, head: [0, 0, 0, 1], face: { jawOpen: 0 }, joints: { nose: joint(0) } }
const NEWER: PoseFrame = { seq: 2, t: 200, head: HALF_TURN, face: { jawOpen: 1 }, joints: { nose: joint(1) } }

describe('interpolatePoseFrames', () => {
  it('blends joints, head and face', () => {
    const blended = interpolatePoseFrames(OLDER, NEWER, 0.25)

    expect(blended.joints.nose?.x).toBeCloseTo(0.25)
    expect(blended.face.jawOpen).toBeCloseTo(0.25)
    expect(blended.head[1]).toBeCloseTo(Math.sin(Math.PI / 16)) // a quarter of 90 degrees
    expect(blended.t).toBeCloseTo(125)
    expect(blended.seq).toBe(2)
  })

  it('returns the frames themselves at either end', () => {
    expect(interpolatePoseFrames(OLDER, NEWER, 0)).toBe(OLDER)
    expect(interpolatePoseFrames(OLDER, NEWER, 1)).toBe(NEWER)
  })

  it('does not blend a joint that is hidden or missing in either frame', () => {
    const older = { ...OLDER, joints: { nose: joint(0, 0.2), leftWrist: joint(0), leftElbow: joint(0) } }
    const newer = { ...NEWER, joints: { nose: joint(1), leftWrist: joint(1, 0.2), rightWrist: joint(1) } }

    expect(interpolatePoseFrames(older, newer, 0.9).joints).toEqual(older.joints)
  })

  it('does not blend the head or face when either frame has no detected face', () => {
    const lost = interpolatePoseFrames(OLDER, { ...NEWER, face: {} }, 0.5)
    expect(lost).toMatchObject({ head: OLDER.head, face: OLDER.face })

    const found = interpolatePoseFrames({ ...OLDER, face: {} }, NEWER, 0.5)
    expect(found).toMatchObject({ head: OLDER.head, face: {} })
  })
})
