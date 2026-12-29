export const REDUCED_UPDATES_PER_SECOND = 15

// Decides which frames to send so they average `updatesPerSecond`. Times
// are the frames' own capture times, in milliseconds.
//
// Each frame is checked against a steady schedule instead of the time since
// the last one sent. Camera frames arrive slightly unevenly, so with a plain
// "at least 67 ms since the last" rule a frame that came at 66 ms would be
// skipped, and 30 frames a second would drop to 10 instead of 15.
export function createFrameLimiter(updatesPerSecond: number): (t: number) => boolean {
  const interval = 1000 / updatesPerSecond
  let nextDue: number | null = null

  return (t) => {
    if (nextDue !== null && t < nextDue) return false
    // After a gap, start a new schedule rather than rushing to catch up.
    nextDue = nextDue === null || t - nextDue > interval ? t + interval : nextDue + interval
    return true
  }
}
