import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useFrameRate } from './useFrameRate'

// Longer than the hook's refresh interval, so fps has been recomputed.
const REFRESH_MS = 300

describe('useFrameRate', () => {
  let now = 0

  beforeEach(() => {
    now = 0
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    vi.spyOn(performance, 'now').mockImplementation(() => now)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function advance(ms: number) {
    now += ms
    act(() => {
      vi.advanceTimersByTime(ms)
    })
  }

  function renderFrameRate() {
    return renderHook((seq: number | null) => useFrameRate(seq), { initialProps: null as number | null })
  }

  it('counts frames that arrived within the last second', () => {
    const { result, rerender } = renderFrameRate()

    for (let seq = 1; seq <= 3; seq++) {
      now += 100
      rerender(seq)
    }
    advance(REFRESH_MS)

    expect(result.current).toBe(3)
  })

  it('drops frames once they fall outside the one-second window', () => {
    const { result, rerender } = renderFrameRate()

    rerender(1)
    now += 1500
    rerender(2)
    advance(REFRESH_MS)

    expect(result.current).toBe(1)
  })

  it('reports 0 while there is no frame yet', () => {
    const { result } = renderFrameRate()
    advance(REFRESH_MS)
    expect(result.current).toBe(0)
  })

  it('decays to 0 once frames stop arriving, without waiting for a new frame', () => {
    const { result, rerender } = renderFrameRate()

    rerender(1)
    advance(REFRESH_MS)
    expect(result.current).toBe(1)

    advance(2000)
    expect(result.current).toBe(0)
  })

  it('does not set state in response to each frame', () => {
    let renders = 0
    const { rerender } = renderHook(
      (seq: number | null) => {
        renders += 1
        return useFrameRate(seq)
      },
      { initialProps: null as number | null },
    )
    const rendersBefore = renders

    for (let seq = 1; seq <= 10; seq++) rerender(seq)

    // One render per rerender call; setting state per frame would add more.
    expect(renders - rendersBefore).toBe(10)
  })
})
