import { useEffect } from 'react'
import type { ControlMessage, QualityLevel } from '../shared'

// Tells the other side, over the `control` channel, which step of the weak
// network ladder this side is sending at, so it can explain a still avatar.
export function useSendQuality(channel: RTCDataChannel | null, level: QualityLevel): void {
  useEffect(() => {
    if (!channel) return
    const openChannel = channel

    function sendLevel(): void {
      const message: ControlMessage = { type: 'quality', level }
      openChannel.send(JSON.stringify(message))
    }

    if (channel.readyState === 'open') {
      sendLevel()
      return
    }
    // The channel can open after the call connects. Without this, a level
    // reached before then would never be sent.
    channel.addEventListener('open', sendLevel)
    return () => {
      channel.removeEventListener('open', sendLevel)
    }
  }, [channel, level])
}
