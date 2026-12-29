import type { JointName, PoseFrame } from '../shared'

// The hips stay: the spine is aimed from them, so without them the upper
// body would stop leaning. A joint that is left out counts as hidden, so the
// avatar's legs ease back to standing (docs/protocol.md).
const LEG_JOINTS: ReadonlySet<string> = new Set<JointName>(['leftKnee', 'rightKnee', 'leftAnkle', 'rightAnkle'])

export function dropLegs(frame: PoseFrame): PoseFrame {
  const joints = Object.fromEntries(Object.entries(frame.joints).filter(([name]) => !LEG_JOINTS.has(name)))
  return { ...frame, joints }
}
