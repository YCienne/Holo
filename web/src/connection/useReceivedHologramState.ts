import { useEffect, useState } from 'react'
import { parseControlMessage } from './parseControlMessage'

// Tracks the peer's hologram state from `control` channel messages, so
// the call screen can show "Hologram paused" when they turn theirs off.
// Defaults to 'on' until told otherwise, and resets when given a new
// channel (a fresh connection starts from a clean slate).
export function useReceivedHologramState(channel: RTCDataChannel | null): 'on' | 'off' {
  const [state, setState] = useState<'on' | 'off'>('on')
  const [trackedChannel, setTrackedChannel] = useState(channel)
  if (channel !== trackedChannel) {
    setTrackedChannel(channel)
    setState('on')
  }

  useEffect(() => {
    if (!channel) return

    function handleMessage(event: MessageEvent<unknown>): void {
      if (typeof event.data !== 'string') return
      const message = parseControlMessage(event.data)
      if (message?.type === 'hologram') setState(message.state)
    }

    channel.addEventListener('message', handleMessage)
    return () => {
      channel.removeEventListener('message', handleMessage)
    }
  }, [channel])

  return state
}
