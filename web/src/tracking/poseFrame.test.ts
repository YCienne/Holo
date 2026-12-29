import { describe, expect, it } from 'vitest'
import type { FaceLandmarkerResult, Landmark, PoseLandmarkerResult } from '@mediapipe/tasks-vision'
import { buildPoseFrame, readFace, readJoints } from './poseFrame'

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

describe('reading and building a PoseFrame', () => {
  it('carries seq and t through unchanged', () => {
    const frame = buildPoseFrame(42, 1234.5, readJoints(fakePoseResult([])), readFace(fakeFaceResult([])))
    expect(frame.seq).toBe(42)
    expect(frame.t).toBe(1234.5)
  })

  it('maps named joints from their MediaPipe pose landmark indexes, flipping Y and Z to the avatar\'s axes', () => {
    const worldLandmarks: Landmark[] = []
    worldLandmarks[11] = landmark(0.1, 0.2, 0.3, 0.99)
    worldLandmarks[16] = landmark(-0.1, -0.2, -0.3, 0.4)

    const joints = readJoints(fakePoseResult(worldLandmarks))

    expect(joints.leftShoulder).toEqual({ x: 0.1, y: -0.2, z: -0.3, visibility: 0.99 })
    expect(joints.rightWrist).toEqual({ x: -0.1, y: 0.2, z: 0.3, visibility: 0.4 })
    expect(joints.leftElbow).toBeUndefined()
  })

  it('puts an upright shoulder above an upright hip once Y is flipped', () => {
    // MediaPipe's world Y is down, so a shoulder physically above the hip
    // reports a smaller (more negative) raw Y than the hip.
    const worldLandmarks: Landmark[] = []
    worldLandmarks[11] = landmark(0.1, -0.4, 0, 0.99) // leftShoulder, physically up
    worldLandmarks[12] = landmark(-0.1, -0.4, 0, 0.99) // rightShoulder
    worldLandmarks[23] = landmark(0.1, 0, 0, 0.99) // leftHip, physically down
    worldLandmarks[24] = landmark(-0.1, 0, 0, 0.99) // rightHip

    const joints = readJoints(fakePoseResult(worldLandmarks))

    const leftShoulder = joints.leftShoulder
    const leftHip = joints.leftHip
    if (!leftShoulder || !leftHip) throw new Error('expected both joints to be present')
    expect(leftShoulder.y).toBeGreaterThan(leftHip.y)
  })

  it('puts a wrist held out towards the camera in front of the shoulder', () => {
    // MediaPipe's world Z gets smaller towards the camera.
    const worldLandmarks: Landmark[] = []
    worldLandmarks[11] = landmark(0.1, -0.4, 0, 0.99) // leftShoulder
    worldLandmarks[15] = landmark(0.1, -0.4, -0.5, 0.99) // leftWrist, closer to the camera

    const { leftShoulder, leftWrist } = readJoints(fakePoseResult(worldLandmarks))

    if (!leftShoulder || !leftWrist) throw new Error('expected both joints to be present')
    expect(leftWrist.z).toBeGreaterThan(leftShoulder.z)
  })

  it('maps blendshape categories to a name-to-score record', () => {
    const { face } = readFace(
      fakeFaceResult([
        { categoryName: 'jawOpen', score: 0.41 },
        { categoryName: 'eyeBlinkLeft', score: 0.03 },
      ]),
    )

    expect(face).toEqual({ jawOpen: 0.41, eyeBlinkLeft: 0.03 })
  })

  it('converts the facial transformation matrix into the head quaternion', () => {
    // Column-major rotation matrix for a 90-degree rotation about Y, which
    // has a known, easily hand-verified quaternion -- unlike an identity
    // matrix, whose identity-quaternion result a broken conversion could
    // also produce by accident (e.g. always returning the default).
    const ROTATE_Y_90 = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1]
    const { head } = readFace(fakeFaceResult([], ROTATE_Y_90))
    const [x, y, z, w] = head
    expect(x).toBeCloseTo(0, 5)
    expect(y).toBeCloseTo(Math.SQRT1_2, 5)
    expect(z).toBeCloseTo(0, 5)
    expect(w).toBeCloseTo(Math.SQRT1_2, 5)
  })

  it('defaults head to the identity quaternion when no matrix is present', () => {
    const { head } = readFace(fakeFaceResult([]))
    expect(head).toEqual([0, 0, 0, 1])
  })
})
