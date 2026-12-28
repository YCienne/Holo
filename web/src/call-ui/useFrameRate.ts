import { useEffect, useRef, useState } from 'react'

const WINDOW_MS = 1000

// Re-checks the window even with no new frames, so fps decays to 0 after
// tracking stalls instead of showing the last nonzero value forever --
// recording a frame's arrival (below) never calls setFps itself.
const PRUNE_INTERVAL_MS = 250

// Counts how many frames arrived in roughly the last second -- the real,
// observed rate (the behaviour target says to measure instead of assuming
// ~30/s). Recording a frame's timestamp happens on every single arrival
// (driven by a primitive that changes once per frame, PoseFrame.seq), but
// setFps itself only fires from the interval below. Calling it from the
// per-frame effect would set state in an effect after every single commit;
// when the detector keeps the main thread busy, React never sees a commit
// without one and reports "Maximum update depth exceeded".
export function useFrameRate(frameSeq: number | null): number {
  const timestamps = useRef<number[]>([])
  const [fps, setFps] = useState(0)

  useEffect(() => {
    if (frameSeq === null) return
    timestamps.current.push(performance.now())
  }, [frameSeq])

  useEffect(() => {
    function pruneAndUpdate() {
      const now = performance.now()
      while (timestamps.current.length > 0 && now - (timestamps.current.at(0) ?? now) > WINDOW_MS) {
        timestamps.current.shift()
      }
      setFps(timestamps.current.length)
    }

    pruneAndUpdate()
    const intervalId = setInterval(pruneAndUpdate, PRUNE_INTERVAL_MS)
    return () => {
      clearInterval(intervalId)
    }
  }, [])

  return fps
}
