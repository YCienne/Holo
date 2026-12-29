import { MathUtils, Quaternion } from 'three'
import type { Joint, JointName, PoseFrame } from '../shared'

// Below this a joint is hidden on the receiver (docs/protocol.md).
const VISIBILITY_THRESHOLD = 0.5

function isVisible(joint: Joint | undefined): joint is Joint {
  return joint !== undefined && joint.visibility >= VISIBILITY_THRESHOLD
}

function blendJoint(older: Joint, newer: Joint, amount: number): Joint {
  return {
    x: MathUtils.lerp(older.x, newer.x, amount),
    y: MathUtils.lerp(older.y, newer.y, amount),
    z: MathUtils.lerp(older.z, newer.z, amount),
    visibility: MathUtils.lerp(older.visibility, newer.visibility, amount),
  }
}

// The pose part of the way from one frame to the next: 0 is `older`, 1 is
// `newer`. Anything only one of them really measured isn't blended, as half
// of that would be a guess; it stays as it was in `older` until the newer
// frame is reached.
export function interpolatePoseFrames(older: PoseFrame, newer: PoseFrame, amount: number): PoseFrame {
  if (amount <= 0) return older
  if (amount >= 1) return newer

  const joints: PoseFrame['joints'] = { ...older.joints }
  for (const [name, newerJoint] of Object.entries(newer.joints) as [JointName, Joint][]) {
    const olderJoint = older.joints[name]
    if (isVisible(olderJoint) && isVisible(newerJoint)) joints[name] = blendJoint(olderJoint, newerJoint, amount)
  }

  let { head, face } = older
  // An empty `face` means no face was detected, and `head` is then only a
  // placeholder (docs/protocol.md).
  if (Object.keys(older.face).length > 0 && Object.keys(newer.face).length > 0) {
    const { x, y, z, w } = new Quaternion(...older.head).slerp(new Quaternion(...newer.head), amount)
    head = [x, y, z, w]
    face = Object.fromEntries(
      Object.entries(newer.face).map(([name, score]) => [name, MathUtils.lerp(older.face[name] ?? score, score, amount)]),
    )
  }

  // The newer `seq`, so that starting towards a new frame counts as movement
  // having arrived (the avatar's idle loop watches for that).
  return { seq: newer.seq, t: MathUtils.lerp(older.t, newer.t, amount), head, face, joints }
}
