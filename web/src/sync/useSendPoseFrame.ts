import { useEffect } from 'react'
import type { PoseFrame } from '../shared'
import { packPoseFrame } from './packPoseFrame'

// Sends the local PoseFrame over the `movement` channel whenever a new
// one arrives. Does nothing if the channel isn't open, there is no frame
// yet, or sending is disabled -- hologram off must stop sending at the
// source, not just hide the avatar on the receiver (CLAUDE.md
// non-negotiable #2).
export function useSendPoseFrame(
  channel: RTCDataChannel | null,
  frame: PoseFrame | null,
  enabled: boolean,
): void {
  useEffect(() => {
    if (!enabled || !channel || !frame) return
    if (channel.readyState !== 'open') return
    channel.send(packPoseFrame(frame))
  }, [channel, frame, enabled])
}
