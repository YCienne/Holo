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

// MediaPipe's world landmarks have Y pointing down and Z pointing away from
// the camera. The avatar's rest pose and retargeting maths (see
// avatar/retarget.ts) have Y pointing up and Z pointing forward, out of the
// avatar's chest, which is towards the camera. Negate both here, once, so every PoseFrame on the wire is already in the avatar's
// convention and avatar/ never needs to know about MediaPipe's.
function toJoint(landmark: Landmark): Joint {
  return { x: landmark.x, y: -landmark.y, z: -landmark.z, visibility: landmark.visibility }
}

export type JointReadings = PoseFrame['joints']
export type FaceReading = Pick<PoseFrame, 'head' | 'face'>

// The two readers run inside the detector workers, so only the values a
// PoseFrame needs are sent back, not MediaPipe's full result.
export function readJoints(poseResult: PoseLandmarkerResult): JointReadings {
  const worldLandmarks = poseResult.worldLandmarks[0] ?? []
  const joints: JointReadings = {}
  for (const [name, index] of Object.entries(POSE_JOINT_INDEXES) as [JointName, number][]) {
    const landmark = worldLandmarks.at(index)
    if (landmark) {
      joints[name] = toJoint(landmark)
    }
  }
  return joints
}

export function readFace(faceResult: FaceLandmarkerResult): FaceReading {
  const face: Record<string, number> = {}
  const categories = faceResult.faceBlendshapes[0]?.categories ?? []
  for (const category of categories) {
    face[category.categoryName] = category.score
  }

  const matrix = faceResult.facialTransformationMatrixes.at(0)
  const head = matrix ? matrixToQuaternion(matrix.data) : DEFAULT_HEAD
  return { head, face }
}

export function buildPoseFrame(
  seq: number,
  t: number,
  joints: JointReadings,
  { head, face }: FaceReading,
): PoseFrame {
  return { seq, t, head, face, joints }
}
