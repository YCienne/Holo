import { useEffect, useRef, useState } from 'react'

const WINDOW_MS = 1000

// Counts how many frames arrived in roughly the last second, recomputed
// every time a new frame comes in. This measures the real, observed rate
// (the behaviour target says to measure instead of assuming ~30/s), driven
// by a primitive that changes once per frame (PoseFrame.seq) so the effect
// re-runs exactly once per frame.
export function useFrameRate(frameSeq: number | null): number {
  const timestamps = useRef<number[]>([])
  const [fps, setFps] = useState(0)

  useEffect(() => {
    if (frameSeq === null) return

    const now = performance.now()
    timestamps.current.push(now)
    while (timestamps.current.length > 0 && now - (timestamps.current.at(0) ?? now) > WINDOW_MS) {
      timestamps.current.shift()
    }
    setFps(timestamps.current.length)
  }, [frameSeq])

  return fps
}
