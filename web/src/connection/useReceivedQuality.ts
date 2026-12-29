import { useEffect, useState } from 'react'
import type { QualityLevel } from '../shared'
import { parseControlMessage } from './parseControlMessage'

// The step of the weak network ladder the other side says it is sending at.
// Normal until told otherwise, and again whenever the channel changes.
export function useReceivedQuality(channel: RTCDataChannel | null): QualityLevel {
  const [level, setLevel] = useState<QualityLevel>('normal')
  const [trackedChannel, setTrackedChannel] = useState(channel)
  if (channel !== trackedChannel) {
    setTrackedChannel(channel)
    setLevel('normal')
  }

  useEffect(() => {
    if (!channel) return

    function handleMessage(event: MessageEvent<unknown>): void {
      if (typeof event.data !== 'string') return
      const message = parseControlMessage(event.data)
      if (message?.type === 'quality') setLevel(message.level)
    }

    channel.addEventListener('message', handleMessage)
    return () => {
      channel.removeEventListener('message', handleMessage)
    }
  }, [channel])

  return level
}
