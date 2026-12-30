import { useEffect, useState } from 'react'
import { subscribeToControlMessages } from './controlMessages'

// Becomes true once the peer sends `bye` (they hung up). Does not reset:
// once a call is over, it stays over.
export function useReceivedBye(channel: RTCDataChannel | null): boolean {
  const [bye, setBye] = useState(false)

  useEffect(() => {
    if (!channel) return
    return subscribeToControlMessages(channel, (message) => {
      if (message.type === 'bye') setBye(true)
    })
  }, [channel])

  return bye
}
