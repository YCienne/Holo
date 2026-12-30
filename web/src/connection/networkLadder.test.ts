import { describe, expect, it } from 'vitest'
import type { QualityLevel } from '../shared'
import { INITIAL_LADDER_STATE, READINGS_TO_STEP_DOWN, READINGS_TO_STEP_UP, advanceLadder } from './networkLadder'
import type { LadderState } from './networkLadder'
import type { ConnectionStats } from './readConnectionStats'

function reading(voicePacketLoss: number | null, roundTripTimeMs: number | null = 100): ConnectionStats {
  return { voicePacketLoss, roundTripTimeMs, relayed: false }
}

const GOOD = reading(0)
const WEAK = reading(0.06)
const VERY_WEAK = reading(0.2)

function at(level: QualityLevel): LadderState {
  return { ...INITIAL_LADDER_STATE, level }
}

function repeat(state: LadderState, stats: ConnectionStats | null, times: number): LadderState {
  let current = state
  for (let i = 0; i < times; i += 1) current = advanceLadder(current, stats)
  return current
}

describe('advanceLadder', () => {
  it('stays normal on a good connection, including a relayed one at 400 ms', () => {
    expect(repeat(at('normal'), GOOD, 60).level).toBe('normal')
    expect(repeat(at('normal'), reading(0, 400), 60).level).toBe('normal')
  })

  it.each([
    ['voice loss', reading(0.05), 'reduced'],
    ['a slow round trip', reading(0, 600), 'reduced'],
    ['heavy voice loss', reading(0.15), 'frozen'],
    ['a very slow round trip', reading(0, 1200), 'frozen'],
  ])('steps down for %s, but only after three readings in a row', (_name, stats, expected) => {
    expect(repeat(at('normal'), stats, READINGS_TO_STEP_DOWN - 1).level).toBe('normal')
    expect(repeat(at('normal'), stats, READINGS_TO_STEP_DOWN).level).toBe(expected)
  })

  it('ignores bad readings that are not in a row', () => {
    let state = at('normal')
    for (let i = 0; i < 10; i += 1) state = advanceLadder(repeat(state, VERY_WEAK, 2), GOOD)

    expect(state.level).toBe('normal')
  })

  it('counts readings taken before reduced towards frozen', () => {
    const reduced = repeat(advanceLadder(at('normal'), WEAK), VERY_WEAK, 2)
    expect(reduced.level).toBe('reduced')

    expect(advanceLadder(reduced, VERY_WEAK).level).toBe('frozen')
  })

  it('recovers one step at a time, after ten good readings each', () => {
    expect(repeat(at('frozen'), GOOD, READINGS_TO_STEP_UP - 1).level).toBe('frozen')
    const reduced = repeat(at('frozen'), GOOD, READINGS_TO_STEP_UP)
    expect(reduced.level).toBe('reduced')
    expect(repeat(reduced, GOOD, READINGS_TO_STEP_UP - 1).level).toBe('reduced')
    expect(repeat(reduced, GOOD, READINGS_TO_STEP_UP).level).toBe('normal')
  })

  it('starts counting again when a good run is interrupted', () => {
    const interrupted = advanceLadder(repeat(at('reduced'), GOOD, READINGS_TO_STEP_UP - 1), WEAK)

    expect(repeat(interrupted, GOOD, READINGS_TO_STEP_UP - 1).level).toBe('reduced')
  })

  it.each([
    ['reduced', reading(0.04)],
    ['reduced', reading(0, 500)],
    ['frozen', reading(0.12)],
    ['frozen', reading(0, 1000)],
  ] as const)('stays %s between the limits for leaving and entering', (level, stats) => {
    expect(repeat(at(level), stats, 60).level).toBe(level)
  })

  it('stays where it is when nothing is known', () => {
    for (const level of ['normal', 'reduced', 'frozen'] as const) {
      expect(repeat(at(level), null, 60).level).toBe(level)
      expect(repeat(at(level), reading(null, null), 60).level).toBe(level)
    }
  })

  it('does not count readings on either side of an unknown one as in a row', () => {
    const weak = repeat(at('normal'), VERY_WEAK, READINGS_TO_STEP_DOWN - 1)
    expect(repeat(advanceLadder(weak, null), VERY_WEAK, READINGS_TO_STEP_DOWN - 1).level).toBe('normal')

    const recovering = repeat(at('reduced'), GOOD, READINGS_TO_STEP_UP - 1)
    expect(advanceLadder(advanceLadder(recovering, null), GOOD).level).toBe('reduced')
  })

  it('judges by the one number it has', () => {
    expect(repeat(at('normal'), reading(null, 1300), READINGS_TO_STEP_DOWN).level).toBe('frozen')
    expect(repeat(at('reduced'), reading(null, 100), READINGS_TO_STEP_UP).level).toBe('normal')
  })
})
