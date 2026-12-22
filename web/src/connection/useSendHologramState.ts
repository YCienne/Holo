import { useEffect } from 'react'
import type { ControlMessage } from '../shared'

// Sends the hologram state over the `control` channel whenever it
// changes. CLAUDE.md non-negotiable #2: turning the hologram off must
// stop sending at the source and tell the peer, not just hide the
// avatar on the receiver's side.
export function useSendHologramState(channel: RTCDataChannel | null, on: boolean): void {
  useEffect(() => {
    if (!channel || channel.readyState !== 'open') return
    const message: ControlMessage = { type: 'hologram', state: on ? 'on' : 'off' }
    channel.send(JSON.stringify(message))
  }, [channel, on])
}
