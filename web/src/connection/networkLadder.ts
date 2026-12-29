import type { QualityLevel } from '../shared'
import type { ConnectionStats } from './readConnectionStats'

interface Limits {
  roundTripTimeMs: number
  voicePacketLoss: number
}

// Starting estimates, to be tuned on real weak networks. A call through the
// relay already takes 340 to 400 ms while working fine (docs/measurements.md),
// so the round-trip limits have to sit well above that.
const ENTER: Record<'reduced' | 'frozen', Limits> = {
  reduced: { roundTripTimeMs: 600, voicePacketLoss: 0.05 },
  frozen: { roundTripTimeMs: 1200, voicePacketLoss: 0.15 },
}

// Stricter than the limits for entering the same step. With a single limit,
// a connection hovering around it would switch back and forth.
const LEAVE: Record<'reduced' | 'frozen', Limits> = {
  reduced: { roundTripTimeMs: 450, voicePacketLoss: 0.03 },
  frozen: { roundTripTimeMs: 900, voicePacketLoss: 0.1 },
}

// Counted in readings, which arrive about once a second. Quick to step down,
// to protect the voice; slow to step up, so a short good spell isn't mistaken
// for a recovery.
export const READINGS_TO_STEP_DOWN = 3
export const READINGS_TO_STEP_UP = 10

export interface LadderState {
  level: QualityLevel
  // Readings in a row at or past each step's limit. Counted separately so a
  // very bad connection goes straight to frozen, without reduced first.
  pastReducedLimit: number
  pastFrozenLimit: number
  // Readings in a row good enough to leave the current step.
  goodReadings: number
}

export const INITIAL_LADDER_STATE: LadderState = {
  level: 'normal',
  pastReducedLimit: 0,
  pastFrozenLimit: 0,
  goodReadings: 0,
}

// One bad number is enough to call the connection weak.
function isPast(stats: ConnectionStats, limits: Limits): boolean {
  return (
    (stats.roundTripTimeMs !== null && stats.roundTripTimeMs >= limits.roundTripTimeMs) ||
    (stats.voicePacketLoss !== null && stats.voicePacketLoss >= limits.voicePacketLoss)
  )
}

// Works out the weak network ladder's next state from one stats reading.
export function advanceLadder(state: LadderState, stats: ConnectionStats | null): LadderState {
  // Knowing nothing is evidence of neither a good nor a bad network, so stay
  // on this step, but it does break a run of readings in a row. With only one of the two numbers, judge by that one: waiting for
  // both could leave someone stuck on a low step if their browser never
  // reports the other.
  if (stats === null || (stats.roundTripTimeMs === null && stats.voicePacketLoss === null)) {
    return { ...INITIAL_LADDER_STATE, level: state.level }
  }

  const { level } = state
  const pastReducedLimit = isPast(stats, ENTER.reduced) ? state.pastReducedLimit + 1 : 0
  const pastFrozenLimit = isPast(stats, ENTER.frozen) ? state.pastFrozenLimit + 1 : 0
  const goodReadings = level !== 'normal' && !isPast(stats, LEAVE[level]) ? state.goodReadings + 1 : 0

  if (level !== 'frozen' && pastFrozenLimit >= READINGS_TO_STEP_DOWN) {
    return { ...INITIAL_LADDER_STATE, level: 'frozen' }
  }
  if (level === 'normal' && pastReducedLimit >= READINGS_TO_STEP_DOWN) {
    // Keep the frozen count: the readings that led here may already be part
    // of a run towards frozen.
    return { ...INITIAL_LADDER_STATE, level: 'reduced', pastFrozenLimit }
  }
  if (goodReadings >= READINGS_TO_STEP_UP) {
    return { ...INITIAL_LADDER_STATE, level: level === 'frozen' ? 'reduced' : 'normal' }
  }
  return { level, pastReducedLimit, pastFrozenLimit, goodReadings }
}
