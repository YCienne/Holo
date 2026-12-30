import { describe, expect, it } from 'vitest'
import type { PoseFrame } from '../shared'
import { MAX_WAIT_MS, createFramePlayback } from './createFramePlayback'

// The sender's clock is far from ours, as it is on a real call.
const CLOCK_DIFFERENCE = 5_000_000
const RENDER_INTERVAL = 1000 / 60

// Someone moving at a steady one metre a second, so `x` in metres is also the
// time in seconds: easy to check both speed and delay.
function frameAt(seq: number, capturedAt: number): PoseFrame {
  return {
    seq,
    t: capturedAt + CLOCK_DIFFERENCE,
    head: [0, 0, 0, 1],
    face: {},
    joints: { nose: { x: capturedAt / 1000, y: 0, z: 0, visibility: 1 } },
  }
}

interface Shown {
  now: number
  frame: PoseFrame
  x: number
}

// Delivers frames after `transit(seq)` ms (null: lost) and draws at 60 a second.
function play(captureTimes: number[], transit: (seq: number) => number | null, until: number): Shown[] {
  const playback = createFramePlayback()
  const pending = captureTimes.flatMap((capturedAt, seq) => {
    const time = transit(seq)
    return time === null ? [] : [{ arrivesAt: capturedAt + time, frame: frameAt(seq, capturedAt) }]
  })
  const shown: Shown[] = []
  for (let now = 0; now < until; now += RENDER_INTERVAL) {
    while (pending.length > 0 && pending[0].arrivesAt <= now) {
      const { arrivesAt, frame } = pending[0]
      playback.add(frame, arrivesAt)
      pending.shift()
    }
    const frame = playback.getFrame(now)
    if (frame) shown.push({ now, frame, x: frame.joints.nose?.x ?? Number.NaN })
  }
  return shown
}

function every(interval: number, until: number): number[] {
  return Array.from({ length: Math.floor(until / interval) }, (_, i) => i * interval)
}

// Leaves out the first seconds, while the timing is still being learned.
function settled(shown: Shown[]): Shown[] {
  return shown.filter(({ now }) => now > 3000)
}

function speeds(shown: Shown[]): number[] {
  return shown.slice(1).map((current, i) => (current.x - shown[i].x) / ((current.now - shown[i].now) / 1000))
}

function averageDelay(shown: Shown[]): number {
  return shown.reduce((sum, { now, x }) => sum + now - x * 1000, 0) / shown.length
}

describe('createFramePlayback', () => {
  it('has nothing to show before the first frame, then shows it at once', () => {
    const playback = createFramePlayback()
    expect(playback.getFrame(0)).toBeNull()

    playback.add(frameAt(0, 0), 50)
    expect(playback.getFrame(51)).toEqual(frameAt(0, 0))
  })

  it.each([15, 30])('moves at an even speed at %i updates a second, about one update behind', (fps) => {
    const shown = settled(play(every(1000 / fps, 6000), () => 50, 6000))

    for (const speed of speeds(shown)) expect(speed).toBeCloseTo(1, 1)
    expect(averageDelay(shown)).toBeGreaterThan(50 + 1000 / fps - 5)
    expect(averageDelay(shown)).toBeLessThan(50 + 1000 / fps + 5)
  })

  it('stays even when frames arrive at uneven times', () => {
    const shown = settled(play(every(1000 / 30, 6000), (seq) => 50 + (seq % 3) * 10, 6000))

    for (const speed of speeds(shown)) {
      expect(speed).toBeGreaterThan(0.85)
      expect(speed).toBeLessThan(1.15)
    }
  })

  it('does not add more delay for the occasional lost frame', () => {
    const shown = settled(play(every(1000 / 30, 6000), (seq) => (seq % 10 === 0 ? null : 50), 6000))

    expect(averageDelay(shown)).toBeLessThan(50 + 1000 / 30 + 10)
  })

  it('never waits longer than the limit, however slow the updates', () => {
    const shown = settled(play(every(400, 8000), () => 50, 8000))
    const newestAge = shown.map(({ now, x }) => now - x * 1000)

    // Right after a frame arrives, playback is at most the limit behind it.
    expect(Math.min(...newestAge)).toBeLessThanOrEqual(50 + MAX_WAIT_MS + RENDER_INTERVAL)
  })

  it('reports the delay it adds, without the network’s share', () => {
    const playback = createFramePlayback()
    expect(playback.getWait()).toBeNull()
    let shownAge = 0
    every(1000 / 30, 3000).forEach((capturedAt, seq) => {
      playback.add(frameAt(seq, capturedAt), capturedAt + 50)
      const x = playback.getFrame(capturedAt + 50)?.joints.nose?.x ?? Number.NaN
      shownAge = capturedAt + 50 - x * 1000
    })

    expect(playback.getWait()).toBeCloseTo(shownAge - 50)
    expect(playback.getWait()).toBeCloseTo(1000 / 30)
  })

  it('never moves backwards when the updates slow from 30 to 15 a second', () => {
    const captureTimes = [...every(1000 / 30, 3000), ...every(1000 / 15, 3000).map((t) => t + 3000)]
    const shown = play(captureTimes, () => 50, 6000)

    for (const speed of speeds(shown)) expect(speed).toBeGreaterThanOrEqual(0)
  })

  it('holds the last pose when updates stop, without a new seq, so the idle loop can start', () => {
    const captureTimes = every(40, 1000)
    const shown = play(captureTimes, () => 50, 3000).filter(({ now }) => now > 1200)

    for (const { frame } of shown) expect(frame).toEqual(frameAt(24, 960))
  })

  it('picks up again promptly after a long pause', () => {
    const captureTimes = [...every(1000 / 30, 1000), ...every(1000 / 30, 2000).map((t) => t + 11_000)]
    const shown = play(captureTimes, () => 50, 13_000).filter(({ now }) => now > 11_200)

    for (const { now, x } of shown) expect(now - x * 1000).toBeLessThan(50 + MAX_WAIT_MS + RENDER_INTERVAL)
  })

  it('starts again if the sender’s clock goes backwards', () => {
    const playback = createFramePlayback()
    playback.add(frameAt(1, 9000), 9050)
    playback.getFrame(9060)

    playback.add(frameAt(2, 100), 9100)

    expect(playback.getFrame(9110)).toEqual(frameAt(2, 100))
  })

  it('catches up when drawing resumes after the tab was hidden', () => {
    const playback = createFramePlayback()
    every(1000 / 30, 60_000).forEach((capturedAt, seq) => {
      playback.add(frameAt(seq, capturedAt), capturedAt + 50)
    })

    const x = playback.getFrame(60_020)?.joints.nose?.x ?? 0
    expect(60_020 - x * 1000).toBeLessThan(50 + MAX_WAIT_MS)
  })
})
