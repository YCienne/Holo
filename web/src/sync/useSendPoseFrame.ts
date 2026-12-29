import { useEffect, useRef, useState } from 'react'
import type { PoseFrame, QualityLevel } from '../shared'
import { REDUCED_UPDATES_PER_SECOND, createFrameLimiter } from './createFrameLimiter'
import { dropLegs } from './dropLegs'
import { packPoseFrame } from './packPoseFrame'

// Sends the local PoseFrame over the `movement` channel whenever a new
// one arrives. Does nothing if the channel isn't open, there is no frame
// yet, or sending is disabled -- hologram off must stop sending at the
// source, not just hide the avatar on the receiver (CLAUDE.md
// non-negotiable #2).
//
// `level` is this side's step on the weak network ladder: reduced sends
// fewer, smaller frames, and frozen sends none, leaving the network to the
// voice (non-negotiable #5).
export function useSendPoseFrame(
  channel: RTCDataChannel | null,
  frame: PoseFrame | null,
  enabled: boolean,
  level: QualityLevel,
): void {
  const [shouldSendReduced] = useState(() => createFrameLimiter(REDUCED_UPDATES_PER_SECOND))
  // The effect also runs when only the level changes; without this it would
  // send the current frame a second time.
  const lastSentRef = useRef<PoseFrame | null>(null)

  useEffect(() => {
    if (!enabled || level === 'frozen' || !channel || !frame) return
    if (channel.readyState !== 'open' || frame === lastSentRef.current) return
    if (level === 'reduced' && !shouldSendReduced(frame.t)) return

    lastSentRef.current = frame
    channel.send(packPoseFrame(level === 'reduced' ? dropLegs(frame) : frame))
  }, [channel, frame, enabled, level, shouldSendReduced])
}
