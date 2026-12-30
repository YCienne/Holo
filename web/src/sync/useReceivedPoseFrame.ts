import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PoseFrame } from '../shared'
import { createFramePlayback } from './createFramePlayback'
import type { FramePlayback } from './createFramePlayback'
import { createFrameReceiver } from './createFrameReceiver'

export interface ReceivedPoseFrame {
  // The newest frame, exactly as received.
  frame: PoseFrame | null
  // The pose to draw right now, blended between received frames. For a
  // consumer (AvatarScene) that asks once per drawn frame on its own render
  // loop. Always the same function, so it never causes a re-render.
  getPoseFrame: () => PoseFrame | null
  // The delay that blending adds, in ms (FramePlayback.getWait).
  getPlaybackWait: () => number | null
}

// Wires an RTCDataChannel (the `movement` channel from `connection`) to a
// frame receiver, exposing the latest PoseFrame received from the other
// peer. A fresh receiver is created per channel, so "last applied seq"
// tracking starts over on every new connection.
export function useReceivedPoseFrame(channel: RTCDataChannel | null): ReceivedPoseFrame {
  const [frame, setFrame] = useState<PoseFrame | null>(null)
  const playbackRef = useRef<FramePlayback | null>(null)
  // Resets `frame` during render when the channel changes (a new
  // connection), rather than in an effect, following React's own pattern
  // for adjusting state in response to a changed prop. React forbids
  // writing a ref during render, so playback is reset in a layout effect:
  // that runs as part of the same commit, before the avatar's next
  // animation frame could read the old connection's pose.
  const [trackedChannel, setTrackedChannel] = useState(channel)
  if (channel !== trackedChannel) {
    setTrackedChannel(channel)
    setFrame(null)
  }

  useLayoutEffect(() => {
    playbackRef.current = createFramePlayback()
  }, [channel])

  useEffect(() => {
    if (!channel) return

    const receiver = createFrameReceiver()

    function handleMessage(event: MessageEvent<unknown>): void {
      if (typeof event.data !== 'string') return
      const received = receiver.receive(event.data)
      if (received) {
        playbackRef.current?.add(received, performance.now())
        setFrame(received)
      }
    }

    channel.addEventListener('message', handleMessage)
    return () => {
      channel.removeEventListener('message', handleMessage)
    }
  }, [channel])

  const getPoseFrame = useCallback(() => playbackRef.current?.getFrame(performance.now()) ?? null, [])

  const getPlaybackWait = useCallback(() => playbackRef.current?.getWait() ?? null, [])

  return { frame, getPoseFrame, getPlaybackWait }
}
