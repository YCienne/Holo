import { useEffect, useState } from 'react'
import { subscribeToControlMessages } from './controlMessages'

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
    return subscribeToControlMessages(channel, (message) => {
      if (message.type === 'hologram') setState(message.state)
    })
  }, [channel])

  return state
}
