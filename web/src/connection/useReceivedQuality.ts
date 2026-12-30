import { useEffect, useState } from 'react'
import type { QualityLevel } from '../shared'
import { subscribeToControlMessages } from './controlMessages'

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
    return subscribeToControlMessages(channel, (message) => {
      if (message.type === 'quality') setLevel(message.level)
    })
  }, [channel])

  return level
}
