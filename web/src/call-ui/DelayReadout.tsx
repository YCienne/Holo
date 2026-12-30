import { useEffect, useRef, useState } from 'react'
import type { ConnectionStats } from '../connection'
import type { PoseFrame } from '../shared'

const REFRESH_MS = 1000
// About two seconds of frames: enough to steady the number.
const AVERAGED_FRAMES = 40

export interface DelayReadoutProps {
  // This side's newest frame, as sent.
  ownFrame: PoseFrame | null
  stats: ConnectionStats | null
  getPlaybackWait: () => number | null
}

function formatMs(value: number | null): string {
  return value === null ? 'unknown' : `${String(Math.round(value))} ms`
}

function describeRoute(relayed: boolean | null): string {
  if (relayed === null) return 'route unknown'
  return relayed ? 'through the relay' : 'direct'
}

// For measuring delay (docs/measurements.md), shown only on request. The two
// devices' clocks don't agree, so neither can time the whole journey. Each
// shows the parts it can time alone, to be added up by hand.
export function DelayReadout({ ownFrame, stats, getPlaybackWait }: DelayReadoutProps) {
  const trackingDelaysRef = useRef<number[]>([])
  const [shown, setShown] = useState<{ tracking: number | null; wait: number | null }>({ tracking: null, wait: null })

  // Effects run together after a render, so this is the moment
  // useSendPoseFrame sends the same frame. `t` is when its camera frame was
  // taken, by this same clock.
  useEffect(() => {
    if (!ownFrame) {
      trackingDelaysRef.current = []
      return
    }
    trackingDelaysRef.current = [...trackingDelaysRef.current.slice(1 - AVERAGED_FRAMES), performance.now() - ownFrame.t]
  }, [ownFrame])

  useEffect(() => {
    const timer = setInterval(() => {
      const delays = trackingDelaysRef.current
      const total = delays.reduce((sum, delay) => sum + delay, 0)
      setShown({ tracking: delays.length > 0 ? total / delays.length : null, wait: getPlaybackWait() })
    }, REFRESH_MS)
    return () => {
      clearInterval(timer)
    }
  }, [getPlaybackWait])

  const roundTrip = stats?.roundTripTimeMs ?? null
  return (
    <dl className="delay-readout">
      <dt>My tracking</dt>
      <dd>{formatMs(shown.tracking)}</dd>
      <dt>Network, one way</dt>
      <dd>
        {formatMs(roundTrip === null ? null : roundTrip / 2)} ({describeRoute(stats?.relayed ?? null)})
      </dd>
      <dt>My playback wait</dt>
      <dd>{formatMs(shown.wait)}</dd>
    </dl>
  )
}
