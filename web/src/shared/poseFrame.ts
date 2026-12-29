// Mirrors the `pose` message body in docs/protocol.md. `sync` (a later
// module) is responsible for wrapping this in the wire message; `tracking`
// only produces the frame.

export interface Joint {
  x: number
  y: number
  z: number
  visibility: number
}

// The finite set of joints a PoseFrame can carry (Phase 1: spine, neck,
// arms, legs; fingers come later). The single source of truth for which
// names are valid, so `tracking` (which builds a PoseFrame) and `sync`
// (which validates one off the wire) can't drift apart on the set.
export const JOINT_NAMES = [
  'nose',
  'leftShoulder',
  'rightShoulder',
  'leftElbow',
  'rightElbow',
  'leftWrist',
  'rightWrist',
  'leftHip',
  'rightHip',
  'leftKnee',
  'rightKnee',
  'leftAnkle',
  'rightAnkle',
] as const

export type JointName = (typeof JOINT_NAMES)[number]

export interface PoseFrame {
  seq: number
  t: number
  head: [number, number, number, number]
  face: Record<string, number>
  // Partial, not Record<JointName, Joint>: a joint with visibility below
  // 0.5 is left out of this object entirely (hidden on the receiver, not
  // guessed -- see docs/protocol.md), so a lookup can genuinely be absent.
  joints: Partial<Record<JointName, Joint>>
}
