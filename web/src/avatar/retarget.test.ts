import { describe, expect, it } from 'vitest'
import { Quaternion, Vector3 } from 'three'
import type { Joint, PoseFrame } from '../shared'
import { computeAimRotation, computeBodyPose } from './retarget'
import type { RetargetBoneName } from './retarget'

function joint(x: number, y: number, z: number, visibility = 1): Joint {
  return { x, y, z, visibility }
}

function frameWithJoints(joints: Record<string, Joint>): PoseFrame {
  return { seq: 0, t: 0, head: [0, 0, 0, 1], face: {}, joints }
}

// Rest-pose positions, matching retarget.ts's REST table.
const REST = {
  hips: joint(0, 0.9, 0),
  leftShoulder: joint(0.15, 1.3, 0),
  rightShoulder: joint(-0.15, 1.3, 0),
  leftElbow: joint(0.45, 1.3, 0),
  rightElbow: joint(-0.45, 1.3, 0),
  leftWrist: joint(0.7, 1.3, 0),
  rightWrist: joint(-0.7, 1.3, 0),
  leftHip: joint(0.1, 0.9, 0),
  rightHip: joint(-0.1, 0.9, 0),
  leftKnee: joint(0.1, 0.5, 0),
  rightKnee: joint(-0.1, 0.5, 0),
  leftAnkle: joint(0.1, 0.08, 0),
  rightAnkle: joint(-0.1, 0.08, 0),
  nose: joint(0, 1.45, 0.1),
}

describe('computeAimRotation', () => {
  it('gives no rotation when the direction is unchanged (a straight arm)', () => {
    const rotation = computeAimRotation(new Vector3(0, 0, 0), new Vector3(1, 0, 0), new Vector3(5, 5, 0), new Vector3(6, 5, 0))
    expect(rotation.angleTo(new Quaternion())).toBeCloseTo(0, 5)
  })

  it('gives a 90-degree rotation when the direction turns by 90 degrees', () => {
    const restDirection = new Vector3(1, 0, 0)
    const observedDirection = new Vector3(0, 1, 0)
    const rotation = computeAimRotation(new Vector3(0, 0, 0), restDirection, new Vector3(0, 0, 0), observedDirection)

    expect(rotation.angleTo(new Quaternion())).toBeCloseTo(Math.PI / 2, 5)

    // The angle alone doesn't pin down the axis: a 90-degree rotation
    // about a completely unrelated axis would pass the check above
    // without actually turning restDirection to face observedDirection.
    // Apply the rotation and check it lands on the right target.
    const rotated = restDirection.clone().applyQuaternion(rotation)
    expect(rotated.x).toBeCloseTo(observedDirection.x, 5)
    expect(rotated.y).toBeCloseTo(observedDirection.y, 5)
    expect(rotated.z).toBeCloseTo(observedDirection.z, 5)
  })
})

describe('computeBodyPose', () => {
  it('returns no rotations when nothing is visible', () => {
    const frame = frameWithJoints({})
    expect(computeBodyPose(frame)).toEqual({})
  })

  it('gives every bone no rotation at the exact rest pose', () => {
    const frame = frameWithJoints({ ...REST })
    const pose = computeBodyPose(frame)
    for (const rotation of Object.values(pose)) {
      expect(rotation.angleTo(new Quaternion())).toBeCloseTo(0, 4)
    }
  })

  it('keeps the neck upright when the nose is in front of the shoulders, as it is on an upright person', () => {
    // Life-size proportions rather than the rig's: the nose about 21cm
    // above the shoulders and 14cm in front of them.
    const frame = frameWithJoints({ ...REST, nose: joint(0, 1.51, 0.14) })
    const pose = computeBodyPose(frame)

    expect(pose.neck).toBeDefined()
    expect(pose.neck?.angleTo(new Quaternion())).toBeLessThan(0.05)
  })

  it('tips the neck forward when the nose moves forward and down', () => {
    const frame = frameWithJoints({ ...REST, nose: joint(0, 1.4, 0.15) })
    const pose = computeBodyPose(frame)

    const neckDirection = new Vector3(0, 1, 0).applyQuaternion(pose.neck ?? new Quaternion())
    expect(neckDirection.z).toBeGreaterThan(0.1) // towards the viewer
    expect(neckDirection.x).toBeCloseTo(0, 5)
  })

  it('omits a leg segment when its joints have low visibility, instead of guessing', () => {
    const frame = frameWithJoints({
      ...REST,
      leftAnkle: joint(0.1, 0.08, 0, 0.1), // below the 0.5 threshold
    })
    const pose = computeBodyPose(frame)
    expect(pose.leftUpperLeg).toBeDefined() // hip->knee direction still known
    expect(pose.leftLowerLeg).toBeUndefined() // knee->ankle direction is not trustworthy
  })

  it('gives the lower arm no extra local rotation when the whole arm rotates rigidly', () => {
    // The left arm swings straight down from the T-pose, elbow unbent:
    // shoulder stays put, elbow and wrist both move straight down by the
    // same (upper-arm, forearm) segment lengths.
    const frame = frameWithJoints({
      ...REST,
      leftElbow: joint(0.15, 1.0, 0), // 0.3m straight down from the shoulder
      leftWrist: joint(0.15, 0.75, 0), // another 0.25m straight down
    })
    const pose = computeBodyPose(frame)

    expect(pose.leftUpperArm?.angleTo(new Quaternion())).toBeGreaterThan(0.1)
    expect(pose.leftLowerArm?.angleTo(new Quaternion())).toBeCloseTo(0, 4)
  })

  it('gives the lower arm a 90-degree local rotation when only the elbow bends', () => {
    // Upper arm stays at rest; forearm turns 90 degrees from the upper
    // arm's direction (straight down instead of continuing sideways).
    const frame = frameWithJoints({
      ...REST,
      leftWrist: joint(0.45, 1.05, 0), // down from the elbow, not sideways
    })
    const pose = computeBodyPose(frame)

    expect(pose.leftUpperArm?.angleTo(new Quaternion())).toBeCloseTo(0, 4)
    expect(pose.leftLowerArm?.angleTo(new Quaternion())).toBeCloseTo(Math.PI / 2, 2)
  })

  it("composes a visible child against its parent's last known world rotation, not identity, when the parent is invisible this frame", () => {
    const worldRotations: Partial<Record<RetargetBoneName, Quaternion>> = {}

    // Both frames: shoulder and elbow shift together by the same amount in
    // Z, so the arm's own observed direction (shoulder->elbow) stays equal
    // to its rest direction -- the arm itself is "unbent" -- while the
    // shoulder moving still shifts spine's shoulder-center relative to the
    // hips, giving spine a clear, nonzero world rotation.
    const shiftedJoints = {
      leftShoulder: joint(0.15, 1.3, 0.3),
      rightShoulder: joint(-0.15, 1.3, 0.3),
      leftElbow: joint(0.45, 1.3, 0.3),
    }

    computeBodyPose(frameWithJoints({ ...REST, ...shiftedJoints }), worldRotations)
    const spineWorldRotation = worldRotations.spine ?? new Quaternion()
    expect(spineWorldRotation.angleTo(new Quaternion())).toBeGreaterThan(0.1)

    // Frame 2: hips drop below the visibility threshold, so spine's segment
    // can't be recomputed -- but the arm stays fully visible.
    const frame2 = frameWithJoints({
      ...REST,
      ...shiftedJoints,
      leftHip: joint(0.1, 0.9, 0, 0.1),
      rightHip: joint(-0.1, 0.9, 0, 0.1),
    })
    const pose = computeBodyPose(frame2, worldRotations)

    // The arm itself is unbent, so its local rotation should equal the
    // inverse of spine's carried-forward world rotation -- not identity,
    // which an identity-parent fallback would give instead.
    expect(pose.leftUpperArm?.angleTo(spineWorldRotation.clone().invert())).toBeCloseTo(0, 4)
    expect(pose.leftUpperArm?.angleTo(new Quaternion())).toBeGreaterThan(0.1)
  })
})
