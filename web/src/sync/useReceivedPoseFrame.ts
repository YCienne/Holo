import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { PoseFrame } from '../shared'
import { createFrameReceiver } from './createFrameReceiver'

export interface ReceivedPoseFrame {
  frame: PoseFrame | null
  // Mirrors `frame`, updated in the same place, for a consumer (AvatarScene)
  // that reads the latest frame on its own render loop (R3F's useFrame)
  // rather than needing a React re-render for every single one.
  frameRef: RefObject<PoseFrame | null>
}

// Wires an RTCDataChannel (the `movement` channel from `connection`) to a
// frame receiver, exposing the latest PoseFrame received from the other
// peer. A fresh receiver is created per channel, so "last applied seq"
// tracking starts over on every new connection.
export function useReceivedPoseFrame(channel: RTCDataChannel | null): ReceivedPoseFrame {
  const [frame, setFrame] = useState<PoseFrame | null>(null)
  const frameRef = useRef<PoseFrame | null>(null)
  // Resets `frame` during render when the channel changes (a new
  // connection), rather than in an effect, following React's own pattern
  // for adjusting state in response to a changed prop. frameRef can't
  // follow the same pattern (React forbids writing a ref during render,
  // since a render can be discarded/retried); it's reset below instead,
  // in the effect that already reruns per channel -- a one-effect-cycle
  // window where it and `frame` could disagree is an acceptable tradeoff.
  const [trackedChannel, setTrackedChannel] = useState(channel)
  if (channel !== trackedChannel) {
    setTrackedChannel(channel)
    setFrame(null)
  }

  useEffect(() => {
    frameRef.current = null
    if (!channel) return

    const receiver = createFrameReceiver()

    function handleMessage(event: MessageEvent<unknown>): void {
      if (typeof event.data !== 'string') return
      const received = receiver.receive(event.data)
      if (received) {
        frameRef.current = received
        setFrame(received)
      }
    }

    channel.addEventListener('message', handleMessage)
    return () => {
      channel.removeEventListener('message', handleMessage)
    }
  }, [channel])

  return { frame, frameRef }
}
