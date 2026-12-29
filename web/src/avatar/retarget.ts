import { Quaternion, Vector3 } from 'three'
import type { Joint, PoseFrame } from '../shared'

// T-pose world positions (metres) for the bones retargeted here, matching
// the rig web/scripts/generate-test-vrm.mjs builds. If that rig's
// proportions change, these must change with it.
const REST: Record<string, [number, number, number]> = {
  hips: [0, 0.9, 0],
  leftUpperArm: [0.15, 1.3, 0],
  leftLowerArm: [0.45, 1.3, 0],
  rightUpperArm: [-0.15, 1.3, 0],
  rightLowerArm: [-0.45, 1.3, 0],
  // Not a bone: the front of the rig's head box, level with the head joint.
  // The neck is aimed at the tracked nose, which sits in front of the neck
  // even when someone is upright, so its rest direction must include that
  // forward offset. Aiming from the head joint instead would make the
  // avatar lean forward all the time.
  nose: [0, 1.45, 0.1],
  leftUpperLeg: [0.1, 0.9, 0],
  leftLowerLeg: [0.1, 0.5, 0],
  rightUpperLeg: [-0.1, 0.9, 0],
  rightLowerLeg: [-0.1, 0.5, 0],
}

export type RetargetBoneName =
  | 'spine'
  | 'neck'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'rightUpperLeg'
  | 'rightLowerLeg'

const VISIBILITY_THRESHOLD = 0.5

// Parent-first order: a bone's parent always appears before it. Shared by
// computeBodyPose's segments below (which add this frame's rest/observed
// positions) and by bodyDriver, which needs the same hierarchy to recompute
// every bone's actual rendered world rotation each frame -- including
// bones that aren't visible this frame but whose parent still moved.
export const BONE_HIERARCHY: { bone: RetargetBoneName; parent: RetargetBoneName | null }[] = [
  { bone: 'spine', parent: null },
  { bone: 'neck', parent: 'spine' },
  { bone: 'leftUpperArm', parent: 'spine' },
  { bone: 'leftLowerArm', parent: 'leftUpperArm' },
  { bone: 'rightUpperArm', parent: 'spine' },
  { bone: 'rightLowerArm', parent: 'rightUpperArm' },
  { bone: 'leftUpperLeg', parent: null },
  { bone: 'leftLowerLeg', parent: 'leftUpperLeg' },
  { bone: 'rightUpperLeg', parent: null },
  { bone: 'rightLowerLeg', parent: 'rightUpperLeg' },
]

function toVector3(point: readonly [number, number, number]): Vector3 {
  return new Vector3(...point)
}

function visibleJointVector(joint: Joint | undefined): Vector3 | undefined {
  if (!joint || joint.visibility < VISIBILITY_THRESHOLD) return undefined
  return new Vector3(joint.x, joint.y, joint.z)
}

function midpoint(a: Vector3, b: Vector3): Vector3 {
  return a.clone().add(b).multiplyScalar(0.5)
}

// The rotation that aims the rest-pose bone direction at the observed
// direction (Retargeting rules, "Body" bullet): the direction between a
// bone's two joints, matched against the bone's direction in the avatar's
// T-pose, via `Quaternion.setFromUnitVectors`.
export function computeAimRotation(
  restFrom: Vector3,
  restTo: Vector3,
  observedFrom: Vector3,
  observedTo: Vector3,
): Quaternion {
  const restDirection = restTo.clone().sub(restFrom).normalize()
  const observedDirection = observedTo.clone().sub(observedFrom).normalize()
  return new Quaternion().setFromUnitVectors(restDirection, observedDirection)
}

interface Segment {
  bone: RetargetBoneName
  parent: RetargetBoneName | null
  restFrom: Vector3
  restTo: Vector3
  observedFrom: Vector3 | undefined
  observedTo: Vector3 | undefined
}

// Computes the LOCAL rotation to apply to each bone this frame, walking
// parent bones first so a child's rotation is relative to its parent (the
// Retargeting rules' "parent first" bullet). A bone is left out of the
// result entirely when its source joints are missing or have visibility
// below 0.5 -- docs/protocol.md says a joint like that is hidden on the
// receiver, not guessed, so the caller (bodyDriver) eases that bone back
// to rest instead of holding whatever pose it last had.
export function computeBodyPose(
  frame: PoseFrame,
  // Seeded with each bone's actual rendered WORLD rotation as of the end
  // of the previous frame (identity/missing if never seen). Within this
  // call, a bone visible this frame overwrites its own entry with its
  // fresh rotation -- so a child whose parent is ALSO visible this same
  // frame composes against that fresh value, as it should. A bone that
  // ISN'T visible this frame keeps whatever was seeded in, so a visible
  // child still composes against its parent's last real rotation instead
  // of an identity fallback. The caller (bodyDriver) overwrites every
  // entry again after smoothing, for every bone in BONE_HIERARCHY visible
  // or not, so next frame's seed is the actual smoothed, rendered pose --
  // never this frame's unsmoothed targets.
  worldRotations: Partial<Record<RetargetBoneName, Quaternion>> = {},
): Partial<Record<RetargetBoneName, Quaternion>> {
  const joints = frame.joints

  function midpointOf(a: Joint | undefined, b: Joint | undefined): Vector3 | undefined {
    const vectorA = visibleJointVector(a)
    const vectorB = visibleJointVector(b)
    return vectorA && vectorB ? midpoint(vectorA, vectorB) : undefined
  }

  const hipCenter = midpointOf(joints.leftHip, joints.rightHip)
  const shoulderCenter = midpointOf(joints.leftShoulder, joints.rightShoulder)
  const nose = visibleJointVector(joints.nose)

  const restHipCenter = toVector3(REST.hips)
  const restShoulderCenter = midpoint(toVector3(REST.leftUpperArm), toVector3(REST.rightUpperArm))
  const restNose = toVector3(REST.nose)

  // Parents must come before their children in this list.
  const segments: Segment[] = [
    {
      bone: 'spine',
      parent: null,
      restFrom: restHipCenter,
      restTo: restShoulderCenter,
      observedFrom: hipCenter,
      observedTo: shoulderCenter,
    },
    {
      bone: 'neck',
      parent: 'spine',
      restFrom: restShoulderCenter,
      restTo: restNose,
      observedFrom: shoulderCenter,
      observedTo: nose,
    },
    {
      bone: 'leftUpperArm',
      parent: 'spine',
      restFrom: toVector3(REST.leftUpperArm),
      restTo: toVector3(REST.leftLowerArm),
      observedFrom: visibleJointVector(joints.leftShoulder),
      observedTo: visibleJointVector(joints.leftElbow),
    },
    {
      bone: 'leftLowerArm',
      parent: 'leftUpperArm',
      restFrom: toVector3(REST.leftLowerArm),
      restTo: toVector3([0.7, 1.3, 0]), // leftHand rest position
      observedFrom: visibleJointVector(joints.leftElbow),
      observedTo: visibleJointVector(joints.leftWrist),
    },
    {
      bone: 'rightUpperArm',
      parent: 'spine',
      restFrom: toVector3(REST.rightUpperArm),
      restTo: toVector3(REST.rightLowerArm),
      observedFrom: visibleJointVector(joints.rightShoulder),
      observedTo: visibleJointVector(joints.rightElbow),
    },
    {
      bone: 'rightLowerArm',
      parent: 'rightUpperArm',
      restFrom: toVector3(REST.rightLowerArm),
      restTo: toVector3([-0.7, 1.3, 0]), // rightHand rest position
      observedFrom: visibleJointVector(joints.rightElbow),
      observedTo: visibleJointVector(joints.rightWrist),
    },
    {
      bone: 'leftUpperLeg',
      parent: null,
      restFrom: toVector3(REST.leftUpperLeg),
      restTo: toVector3(REST.leftLowerLeg),
      observedFrom: visibleJointVector(joints.leftHip),
      observedTo: visibleJointVector(joints.leftKnee),
    },
    {
      bone: 'leftLowerLeg',
      parent: 'leftUpperLeg',
      restFrom: toVector3(REST.leftLowerLeg),
      restTo: toVector3([0.1, 0.08, 0]), // leftFoot rest position
      observedFrom: visibleJointVector(joints.leftKnee),
      observedTo: visibleJointVector(joints.leftAnkle),
    },
    {
      bone: 'rightUpperLeg',
      parent: null,
      restFrom: toVector3(REST.rightUpperLeg),
      restTo: toVector3(REST.rightLowerLeg),
      observedFrom: visibleJointVector(joints.rightHip),
      observedTo: visibleJointVector(joints.rightKnee),
    },
    {
      bone: 'rightLowerLeg',
      parent: 'rightUpperLeg',
      restFrom: toVector3(REST.rightLowerLeg),
      restTo: toVector3([-0.1, 0.08, 0]), // rightFoot rest position
      observedFrom: visibleJointVector(joints.rightKnee),
      observedTo: visibleJointVector(joints.rightAnkle),
    },
  ]

  const localRotations: Partial<Record<RetargetBoneName, Quaternion>> = {}

  for (const segment of segments) {
    if (!segment.observedFrom || !segment.observedTo) continue

    const worldRotation = computeAimRotation(segment.restFrom, segment.restTo, segment.observedFrom, segment.observedTo)

    // A parent visible earlier in this same loop has already overwritten
    // its own entry below with ITS fresh rotation; an invisible parent's
    // entry is still whatever was seeded in from last frame. Either way,
    // this is the parent's best-known rotation right now.
    const parentWorldRotation = segment.parent ? (worldRotations[segment.parent] ?? new Quaternion()) : new Quaternion()
    localRotations[segment.bone] = parentWorldRotation.clone().invert().multiply(worldRotation)
    worldRotations[segment.bone] = worldRotation
  }

  return localRotations
}
