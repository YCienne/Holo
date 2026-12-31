import type { Joint, PoseFrame } from '../shared'

// Decimal places kept for each value, from the table in docs/protocol.md.
// The trackers give up to 20 digits per number, far finer than they can
// measure, and those digits would be most of the message.
const JOINT_POSITION_DECIMALS = 3
const VISIBILITY_DECIMALS = 2
const HEAD_DECIMALS = 4
const FACE_SCORE_DECIMALS = 2
const TIME_DECIMALS = 1

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function roundJoint({ x, y, z, visibility }: Joint): Joint {
  return {
    x: round(x, JOINT_POSITION_DECIMALS),
    y: round(y, JOINT_POSITION_DECIMALS),
    z: round(z, JOINT_POSITION_DECIMALS),
    visibility: round(visibility, VISIBILITY_DECIMALS),
  }
}

function mapValues<In, Out>(
  record: Record<string, In>,
  change: (value: In) => Out,
): Record<string, Out> {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, change(value)]))
}

// The only place a PoseFrame becomes a `pose` wire message (CLAUDE.md:
// "sync is the only place that turns a PoseFrame into a message and back").
export function packPoseFrame({ seq, t, head, face, joints }: PoseFrame): string {
  return JSON.stringify({
    type: 'pose',
    seq,
    t: round(t, TIME_DECIMALS),
    head: head.map((value) => round(value, HEAD_DECIMALS)),
    face: mapValues(face, (score) => round(score, FACE_SCORE_DECIMALS)),
    joints: mapValues(joints, roundJoint),
  })
}
