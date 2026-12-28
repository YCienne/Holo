import type { FaceLandmarkerResult, Landmark, PoseLandmarkerResult } from '@mediapipe/tasks-vision'
import type { Joint, JointName, PoseFrame } from '../shared'
import { matrixToQuaternion } from './matrixToQuaternion'

// Indexes into MediaPipe Pose Landmarker's 33-point world-landmark output.
// Only the joints needed for Phase 1 retargeting (spine, neck, arms, legs)
// are named here; fingers come later, and face landmarks are covered by
// Face Landmarker instead. Keyed by JointName (not a bare string) so this
// map can't drift from the set PoseFrame.joints is actually allowed to carry.
const POSE_JOINT_INDEXES: Record<JointName, number> = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
}

const DEFAULT_HEAD: [number, number, number, number] = [0, 0, 0, 1]

// MediaPipe's world landmarks are Y-down (image-like); the avatar's rest
// pose and retargeting maths (see avatar/retarget.ts) are Y-up. Negate Y
// here, once, so every PoseFrame on the wire is already in the avatar's
// convention and avatar/ never needs to know about MediaPipe's.
function toJoint(landmark: Landmark): Joint {
  return { x: landmark.x, y: -landmark.y, z: landmark.z, visibility: landmark.visibility }
}

export function buildPoseFrame(
  seq: number,
  t: number,
  poseResult: PoseLandmarkerResult,
  faceResult: FaceLandmarkerResult,
): PoseFrame {
  const worldLandmarks = poseResult.worldLandmarks[0] ?? []
  const joints: Partial<Record<JointName, Joint>> = {}
  for (const [name, index] of Object.entries(POSE_JOINT_INDEXES) as [JointName, number][]) {
    const landmark = worldLandmarks.at(index)
    if (landmark) {
      joints[name] = toJoint(landmark)
    }
  }

  const face: Record<string, number> = {}
  const categories = faceResult.faceBlendshapes[0]?.categories ?? []
  for (const category of categories) {
    face[category.categoryName] = category.score
  }

  const matrix = faceResult.facialTransformationMatrixes.at(0)
  const head = matrix ? matrixToQuaternion(matrix.data) : DEFAULT_HEAD

  return { seq, t, head, face, joints }
}
