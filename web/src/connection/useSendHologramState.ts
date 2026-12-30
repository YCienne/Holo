import { useEffect } from 'react'
import type { ControlMessage } from '../shared'

// Sends the hologram state over the `control` channel whenever it
// changes. CLAUDE.md non-negotiable #2: turning the hologram off must
// stop sending at the source and tell the peer, not just hide the
// avatar on the receiver's side.
export function useSendHologramState(channel: RTCDataChannel | null, on: boolean): void {
  useEffect(() => {
    if (!channel) return
    const openChannel = channel

    function sendState(): void {
      const message: ControlMessage = { type: 'hologram', state: on ? 'on' : 'off' }
      openChannel.send(JSON.stringify(message))
    }

    if (channel.readyState === 'open') {
      sendState()
      return
    }
    // After reconnecting with the hologram off, the new channel is still
    // opening. Without this the other side would never be told it is off.
    channel.addEventListener('open', sendState)
    return () => {
      channel.removeEventListener('open', sendState)
    }
  }, [channel, on])
}
