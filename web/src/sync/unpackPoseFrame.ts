import { JOINT_NAMES } from '../shared'
import type { Joint, JointName, PoseFrame } from '../shared'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNumberQuadruple(value: unknown): value is [number, number, number, number] {
  return Array.isArray(value) && value.length === 4 && value.every((item) => typeof item === 'number')
}

function isFaceRecord(value: unknown): value is Record<string, number> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'number')
}

function isJoint(value: unknown): value is Joint {
  return (
    isRecord(value) &&
    typeof value.x === 'number' &&
    typeof value.y === 'number' &&
    typeof value.z === 'number' &&
    typeof value.visibility === 'number'
  )
}

function isJointName(value: string): value is JointName {
  return (JOINT_NAMES as readonly string[]).includes(value)
}

function isJointsRecord(value: unknown): value is Partial<Record<JointName, Joint>> {
  return isRecord(value) && Object.entries(value).every(([key, item]) => isJointName(key) && isJoint(item))
}

// Validates a raw `movement` channel message into a PoseFrame. Anything
// unparsable, missing a field, or the wrong shape is dropped (returns
// null) rather than guessed at (CLAUDE.md: validate every message
// received from the network before using it).
export function unpackPoseFrame(raw: string): PoseFrame | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }

  if (!isRecord(data) || data.type !== 'pose') return null
  if (typeof data.seq !== 'number' || typeof data.t !== 'number') return null
  if (!isNumberQuadruple(data.head)) return null
  if (!isFaceRecord(data.face)) return null
  if (!isJointsRecord(data.joints)) return null

  return { seq: data.seq, t: data.t, head: data.head, face: data.face, joints: data.joints }
}
