import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { ConnectionStats } from './readConnectionStats'
import { useNetworkLadder } from './useNetworkLadder'

const VERY_WEAK: ConnectionStats = { roundTripTimeMs: 100, voicePacketLoss: 0.5, relayed: false }

function renderLadder() {
  const initialProps: { stats: ConnectionStats | null; connection: string } = { stats: null, connection: 'first' }
  return renderHook(({ stats, connection }: typeof initialProps) => useNetworkLadder(stats, connection), {
    initialProps,
  })
}

describe('useNetworkLadder', () => {
  it('counts each reading once, however often it renders', () => {
    const { result, rerender } = renderLadder()

    const sameReading = { ...VERY_WEAK }
    for (let i = 0; i < 10; i += 1) rerender({ stats: sameReading, connection: 'first' })
    expect(result.current).toBe('normal')

    rerender({ stats: { ...VERY_WEAK }, connection: 'first' })
    rerender({ stats: { ...VERY_WEAK }, connection: 'first' })
    expect(result.current).toBe('frozen')
  })

  it('starts again from normal on a new connection', () => {
    const { result, rerender } = renderLadder()
    for (let i = 0; i < 3; i += 1) rerender({ stats: { ...VERY_WEAK }, connection: 'first' })
    expect(result.current).toBe('frozen')

    rerender({ stats: null, connection: 'second' })
    expect(result.current).toBe('normal')
  })
})
