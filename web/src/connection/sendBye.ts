import type { ControlMessage } from '../shared'

// A one-shot send (hanging up), not a hook: there is no ongoing state to
// resend on change the way hologram state has.
export function sendBye(channel: RTCDataChannel | null): void {
  if (!channel || channel.readyState !== 'open') return
  const message: ControlMessage = { type: 'bye' }
  channel.send(JSON.stringify(message))
}
