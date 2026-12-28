import { useCallback, useEffect, useRef, useState } from 'react'

const WINDOW_MS = 1000

// Re-checks the window even with no new frames, so fps decays to 0 after
// tracking stalls instead of showing the last nonzero value forever --
// the frame-driven effect below only reruns when a frame actually arrives.
const PRUNE_INTERVAL_MS = 250

// Counts how many frames arrived in roughly the last second. Recomputed
// every time a new frame comes in -- this measures the real, observed rate
// (the behaviour target says to measure instead of assuming ~30/s), driven
// by a primitive that changes once per frame (PoseFrame.seq) so that effect
// re-runs exactly once per frame -- and also on the interval above.
export function useFrameRate(frameSeq: number | null): number {
  const timestamps = useRef<number[]>([])
  const [fps, setFps] = useState(0)

  const pruneAndUpdate = useCallback(() => {
    const now = performance.now()
    while (timestamps.current.length > 0 && now - (timestamps.current.at(0) ?? now) > WINDOW_MS) {
      timestamps.current.shift()
    }
    setFps(timestamps.current.length)
  }, [])

  useEffect(() => {
    if (frameSeq === null) return
    timestamps.current.push(performance.now())
    pruneAndUpdate()
  }, [frameSeq, pruneAndUpdate])

  useEffect(() => {
    const intervalId = setInterval(pruneAndUpdate, PRUNE_INTERVAL_MS)
    return () => {
      clearInterval(intervalId)
    }
  }, [pruneAndUpdate])

  return fps
}
