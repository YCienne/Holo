import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { PeerConnection } from './createPeerConnection'
import type { ConnectionStats } from './readConnectionStats'
import { STATS_INTERVAL_MS, useConnectionStats } from './useConnectionStats'

const FIRST: ConnectionStats = { roundTripTimeMs: 100, voicePacketLoss: 0, relayed: false }
const SECOND: ConnectionStats = { roundTripTimeMs: 300, voicePacketLoss: 0.1, relayed: false }

function fakeConnection() {
  const readStats = vi.fn<() => Promise<ConnectionStats>>().mockResolvedValue(FIRST)
  return { readStats, connection: { readStats } as unknown as PeerConnection }
}

async function advance(ms: number): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useConnectionStats', () => {
  it('reads straight away, then once a second', async () => {
    const { readStats, connection } = fakeConnection()
    const { result } = renderHook(() => useConnectionStats(connection))

    await advance(0)
    expect(result.current).toEqual(FIRST)
    expect(readStats).toHaveBeenCalledTimes(1)

    readStats.mockResolvedValue(SECOND)
    await advance(STATS_INTERVAL_MS)
    expect(result.current).toEqual(SECOND)
    expect(readStats).toHaveBeenCalledTimes(2)
  })

  it('stops reading and clears the values when the connection goes away', async () => {
    const { readStats, connection } = fakeConnection()
    const initialProps: { current: PeerConnection | null } = { current: connection }
    const { result, rerender } = renderHook(({ current }: typeof initialProps) => useConnectionStats(current), {
      initialProps,
    })
    await advance(0)

    rerender({ current: null })
    expect(result.current).toBeNull() // at once, not a render later
    await advance(STATS_INTERVAL_MS * 5)

    expect(result.current).toBeNull()
    expect(readStats).toHaveBeenCalledTimes(1)
  })

  it('stops reading on unmount, even with a read still in progress', async () => {
    const { readStats, connection } = fakeConnection()
    let finishRead: (stats: ConnectionStats) => void = () => undefined
    readStats.mockReturnValue(new Promise((resolve) => (finishRead = resolve)))
    const { unmount } = renderHook(() => useConnectionStats(connection))

    unmount()
    finishRead(FIRST)
    await advance(STATS_INTERVAL_MS * 5)

    expect(readStats).toHaveBeenCalledTimes(1)
  })

  it('reports a failed read as unknown, logs only the first failure, and keeps going', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { readStats, connection } = fakeConnection()
    const { result } = renderHook(() => useConnectionStats(connection))
    await advance(0)

    readStats.mockRejectedValueOnce(new Error('no stats')).mockRejectedValueOnce(new Error('no stats'))
    await advance(STATS_INTERVAL_MS * 2)
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    expect(result.current).toBeNull()

    await advance(STATS_INTERVAL_MS)
    expect(result.current).toEqual(FIRST)
  })
})
