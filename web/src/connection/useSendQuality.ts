import { useEffect } from 'react'
import type { ControlMessage, QualityLevel } from '../shared'

// Tells the other side, over the `control` channel, which step of the weak
// network ladder this side is sending at, so it can explain a still avatar.
export function useSendQuality(channel: RTCDataChannel | null, level: QualityLevel): void {
  useEffect(() => {
    if (!channel || channel.readyState !== 'open') return
    const message: ControlMessage = { type: 'quality', level }
    channel.send(JSON.stringify(message))
  }, [channel, level])
}
