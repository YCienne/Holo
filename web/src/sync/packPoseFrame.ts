import type { PoseFrame } from '../shared'

// The only place a PoseFrame becomes a `pose` wire message (CLAUDE.md:
// "sync is the only place that turns a PoseFrame into a message and back").
export function packPoseFrame(frame: PoseFrame): string {
  return JSON.stringify({ type: 'pose', ...frame })
}
