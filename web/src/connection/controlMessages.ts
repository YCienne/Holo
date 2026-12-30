import type { ControlMessage } from '../shared'
import { parseControlMessage } from './parseControlMessage'

// The newest message of each type that has arrived on a channel. Only the
// newest matters: each one replaces the last ("off", then "on").
const latestByChannel = new WeakMap<RTCDataChannel, Map<ControlMessage['type'], ControlMessage>>()

function listen(channel: RTCDataChannel, onMessage: (message: ControlMessage) => void): () => void {
  function handleMessage(event: MessageEvent<unknown>): void {
    if (typeof event.data !== 'string') return
    const message = parseControlMessage(event.data)
    if (message) onMessage(message)
  }

  channel.addEventListener('message', handleMessage)
  return () => {
    channel.removeEventListener('message', handleMessage)
  }
}

// Call as soon as the channel exists. The other side says where it stands
// (hologram, quality) the moment the channel opens, which on a slow device is
// before React has rendered and subscribed. A data channel doesn't keep
// messages for later listeners, so without this they would be lost.
export function rememberControlMessages(channel: RTCDataChannel): void {
  const latest = new Map<ControlMessage['type'], ControlMessage>()
  latestByChannel.set(channel, latest)
  listen(channel, (message) => {
    latest.set(message.type, message)
  })
}

// Calls back with what has already arrived, then with each new message.
// Returns a function that stops it.
export function subscribeToControlMessages(
  channel: RTCDataChannel,
  onMessage: (message: ControlMessage) => void,
): () => void {
  for (const message of latestByChannel.get(channel)?.values() ?? []) onMessage(message)
  return listen(channel, onMessage)
}
