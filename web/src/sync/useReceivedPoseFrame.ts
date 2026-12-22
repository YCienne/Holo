import { useEffect, useState } from 'react'
import type { PoseFrame } from '../shared'
import { createFrameReceiver } from './createFrameReceiver'

// Wires an RTCDataChannel (the `movement` channel from `connection`) to a
// frame receiver, exposing the latest PoseFrame received from the other
// peer. A fresh receiver is created per channel, so "last applied seq"
// tracking starts over on every new connection.
export function useReceivedPoseFrame(channel: RTCDataChannel | null): PoseFrame | null {
  const [frame, setFrame] = useState<PoseFrame | null>(null)
  // Resets `frame` during render when the channel changes (a new
  // connection), rather than in an effect, following React's own pattern
  // for adjusting state in response to a changed prop.
  const [trackedChannel, setTrackedChannel] = useState(channel)
  if (channel !== trackedChannel) {
    setTrackedChannel(channel)
    setFrame(null)
  }

  useEffect(() => {
    if (!channel) return

    const receiver = createFrameReceiver()

    function handleMessage(event: MessageEvent<unknown>): void {
      if (typeof event.data !== 'string') return
      const received = receiver.receive(event.data)
      if (received) setFrame(received)
    }

    channel.addEventListener('message', handleMessage)
    return () => {
      channel.removeEventListener('message', handleMessage)
    }
  }, [channel])

  return frame
}
