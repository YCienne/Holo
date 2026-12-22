import { useEffect, useState } from 'react'
import { parseControlMessage } from './parseControlMessage'

// Becomes true once the peer sends `bye` (they hung up). Does not reset:
// once a call is over, it stays over.
export function useReceivedBye(channel: RTCDataChannel | null): boolean {
  const [bye, setBye] = useState(false)

  useEffect(() => {
    if (!channel) return

    function handleMessage(event: MessageEvent<unknown>): void {
      if (typeof event.data !== 'string') return
      const message = parseControlMessage(event.data)
      if (message?.type === 'bye') setBye(true)
    }

    channel.addEventListener('message', handleMessage)
    return () => {
      channel.removeEventListener('message', handleMessage)
    }
  }, [channel])

  return bye
}
