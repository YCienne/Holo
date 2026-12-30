import { MathUtils } from 'three'
import type { PoseFrame } from '../shared'
import { interpolatePoseFrames } from './interpolatePoseFrames'

// The most delay playback may add. Past this, waiting costs more than the
// slightly uneven movement it would hide.
export const MAX_WAIT_MS = 100

// Used until there are two frames to measure: the gap at 15 updates a second.
const INITIAL_WAIT_MS = 67

// How much recent history the timing is worked out from.
const HISTORY_MS = 2000

// The wait covers this share of recent frames. Covering all of them would let
// a single lost or late frame delay everything after it.
const COVERED_SHARE = 0.8

// Changes in delay are spread out by playing up to 10% faster or slower,
// which isn't noticeable; jumping would be. A difference too big to spread
// out means the timing has really changed, so start again from it.
const MAX_SPEED_CHANGE = 0.1
const JUMP_THRESHOLD_MS = 250

// While the tab is hidden nothing is drawn, so nothing uses up the frames
// that keep arriving.
const MAX_BUFFERED_FRAMES = 60

interface Arrival {
  arrivedAt: number
  // Arrival time minus the sender's `t`. The two clocks aren't synchronised,
  // so this number means nothing alone, but comparing two of them shows
  // which frame took longer to get here.
  transit: number
  // Time between this frame and the one before it, by the sender's clock.
  gap: number | null
}

export interface FramePlayback {
  add(frame: PoseFrame, now: number): void
  getFrame(now: number): PoseFrame | null
  // How far behind the quickest recent frame playback is running, in ms.
  getWait(): number | null
}

// Plays received frames slightly behind live, so that there is normally a
// next frame to blend towards. Without this the avatar chases the newest
// frame, then slows down until another arrives: a visible pulse at 15 updates
// a second.
export function createFramePlayback(): FramePlayback {
  let frames: PoseFrame[] = []
  let arrivals: Arrival[] = []
  // Playback shows the sender's time `now - delay`.
  let delay: number | null = null
  let lastRead = 0

  // The quickest recent frame is the reference for "on time".
  function findQuickestTransit(): number {
    return Math.min(...arrivals.map((arrival) => arrival.transit))
  }

  function computeTargetDelay(): number {
    const quickest = findQuickestTransit()
    // To blend all the way from one frame to the next, the next must be here
    // before playback reaches the first: that takes the gap between them, plus
    // however late the next one was.
    const waits = arrivals
      .flatMap(({ gap, transit }) => (gap === null ? [] : [gap + transit - quickest]))
      .sort((a, b) => a - b)
    const wait = waits[Math.ceil(waits.length * COVERED_SHARE) - 1] ?? INITIAL_WAIT_MS
    return quickest + Math.min(wait, MAX_WAIT_MS)
  }

  return {
    add(frame, now) {
      const previous = frames.at(-1)
      if (previous && frame.t <= previous.t) {
        // Newer by `seq` but not by `t`: the sender's clock went backwards, so
        // nothing known about the timing holds any more.
        frames = []
        arrivals = []
        delay = null
      }
      const gap = arrivals.length > 0 && previous ? frame.t - previous.t : null
      arrivals = arrivals.filter((arrival) => now - arrival.arrivedAt < HISTORY_MS)
      arrivals.push({ arrivedAt: now, transit: now - frame.t, gap })
      frames = [...frames.slice(1 - MAX_BUFFERED_FRAMES), frame]
    },

    getFrame(now) {
      if (frames.length === 0) return null

      const target = computeTargetDelay()
      if (delay === null || Math.abs(target - delay) > JUMP_THRESHOLD_MS) {
        delay = target
      } else {
        const maxChange = (now - lastRead) * MAX_SPEED_CHANGE
        delay += MathUtils.clamp(target - delay, -maxChange, maxChange)
      }
      lastRead = now

      const playbackTime = now - delay
      const nextIndex = frames.findIndex((frame) => frame.t > playbackTime)
      if (nextIndex === 0) return frames[0]
      if (nextIndex === -1) {
        // The next frame is late. Hold the last pose rather than guess.
        frames = frames.slice(-1)
        return frames[0]
      }

      // Everything before the pair being blended is finished with.
      frames = frames.slice(nextIndex - 1)
      const [older, newer] = frames
      return interpolatePoseFrames(older, newer, (playbackTime - older.t) / (newer.t - older.t))
    },

    getWait() {
      return delay === null ? null : delay - findQuickestTransit()
    },
  }
}
