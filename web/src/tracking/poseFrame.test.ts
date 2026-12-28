import { describe, expect, it } from 'vitest'
import type { FaceLandmarkerResult, Landmark, PoseLandmarkerResult } from '@mediapipe/tasks-vision'
import { buildPoseFrame } from './poseFrame'

function landmark(x: number, y: number, z: number, visibility = 1): Landmark {
  return { x, y, z, visibility }
}

function fakePoseResult(worldLandmarks: Landmark[]): PoseLandmarkerResult {
  return { worldLandmarks: [worldLandmarks] } as unknown as PoseLandmarkerResult
}

function fakeFaceResult(
  blendshapes: { categoryName: string; score: number }[],
  matrixData?: number[],
): FaceLandmarkerResult {
  return {
    faceBlendshapes: [{ categories: blendshapes }],
    facialTransformationMatrixes: matrixData ? [{ rows: 4, columns: 4, data: matrixData }] : [],
  } as unknown as FaceLandmarkerResult
}

describe('buildPoseFrame', () => {
  it('carries seq and t through unchanged', () => {
    const frame = buildPoseFrame(42, 1234.5, fakePoseResult([]), fakeFaceResult([]))
    expect(frame.seq).toBe(42)
    expect(frame.t).toBe(1234.5)
  })

  it('maps named joints from their MediaPipe pose landmark indexes, flipping Y to the avatar\'s Y-up convention', () => {
    const worldLandmarks: Landmark[] = []
    worldLandmarks[11] = landmark(0.1, 0.2, 0.3, 0.99)
    worldLandmarks[16] = landmark(-0.1, -0.2, -0.3, 0.4)

    const frame = buildPoseFrame(0, 0, fakePoseResult(worldLandmarks), fakeFaceResult([]))

    expect(frame.joints.leftShoulder).toEqual({ x: 0.1, y: -0.2, z: 0.3, visibility: 0.99 })
    expect(frame.joints.rightWrist).toEqual({ x: -0.1, y: 0.2, z: -0.3, visibility: 0.4 })
    expect(frame.joints.leftElbow).toBeUndefined()
  })

  it('puts an upright shoulder above an upright hip once Y is flipped', () => {
    // MediaPipe's world Y is down, so a shoulder physically above the hip
    // reports a smaller (more negative) raw Y than the hip.
    const worldLandmarks: Landmark[] = []
    worldLandmarks[11] = landmark(0.1, -0.4, 0, 0.99) // leftShoulder, physically up
    worldLandmarks[12] = landmark(-0.1, -0.4, 0, 0.99) // rightShoulder
    worldLandmarks[23] = landmark(0.1, 0, 0, 0.99) // leftHip, physically down
    worldLandmarks[24] = landmark(-0.1, 0, 0, 0.99) // rightHip

    const frame = buildPoseFrame(0, 0, fakePoseResult(worldLandmarks), fakeFaceResult([]))

    const leftShoulder = frame.joints.leftShoulder
    const leftHip = frame.joints.leftHip
    if (!leftShoulder || !leftHip) throw new Error('expected both joints to be present')
    expect(leftShoulder.y).toBeGreaterThan(leftHip.y)
  })

  it('maps blendshape categories to a name-to-score record', () => {
    const frame = buildPoseFrame(
      0,
      0,
      fakePoseResult([]),
      fakeFaceResult([
        { categoryName: 'jawOpen', score: 0.41 },
        { categoryName: 'eyeBlinkLeft', score: 0.03 },
      ]),
    )

    expect(frame.face).toEqual({ jawOpen: 0.41, eyeBlinkLeft: 0.03 })
  })

  it('converts the facial transformation matrix into the head quaternion', () => {
    // Column-major rotation matrix for a 90-degree rotation about Y, which
    // has a known, easily hand-verified quaternion -- unlike an identity
    // matrix, whose identity-quaternion result a broken conversion could
    // also produce by accident (e.g. always returning the default).
    const ROTATE_Y_90 = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1]
    const frame = buildPoseFrame(0, 0, fakePoseResult([]), fakeFaceResult([], ROTATE_Y_90))
    const [x, y, z, w] = frame.head
    expect(x).toBeCloseTo(0, 5)
    expect(y).toBeCloseTo(Math.SQRT1_2, 5)
    expect(z).toBeCloseTo(0, 5)
    expect(w).toBeCloseTo(Math.SQRT1_2, 5)
  })

  it('defaults head to the identity quaternion when no matrix is present', () => {
    const frame = buildPoseFrame(0, 0, fakePoseResult([]), fakeFaceResult([]))
    expect(frame.head).toEqual([0, 0, 0, 1])
  })
})
