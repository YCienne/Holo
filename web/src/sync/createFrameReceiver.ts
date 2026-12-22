import type { PoseFrame } from '../shared'
import { unpackPoseFrame } from './unpackPoseFrame'

export interface FrameReceiver {
  receive(raw: string): PoseFrame | null
}

// Unpacks and validates incoming `pose` messages, dropping any frame at
// or before the last one applied (docs/protocol.md: the receiver drops
// frames older than the last one it applied -- compared by `seq`, not
// `t`, since the two computers' clocks aren't synchronised). A fresh
// receiver should be created per connection: `seq` keeps counting across
// a hologram pause/resume, but a genuine reconnect starts over.
export function createFrameReceiver(): FrameReceiver {
  let lastAppliedSeq: number | null = null

  return {
    receive(raw) {
      const frame = unpackPoseFrame(raw)
      if (!frame) return null
      if (lastAppliedSeq !== null && frame.seq <= lastAppliedSeq) return null

      lastAppliedSeq = frame.seq
      return frame
    },
  }
}
