import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useFrameRate } from './useFrameRate'

describe('useFrameRate', () => {
  it('counts frames that arrived within the last second', () => {
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)

    const { result, rerender } = renderHook((seq: number | null) => useFrameRate(seq), {
      initialProps: null as number | null,
    })

    for (let i = 1; i <= 3; i++) {
      now = i * 100
      act(() => {
        rerender(i)
      })
    }

    expect(result.current).toBe(3)
  })

  it('drops frames once they fall outside the one-second window', () => {
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)

    const { result, rerender } = renderHook((seq: number | null) => useFrameRate(seq), { initialProps: 0 })

    now = 0
    act(() => {
      rerender(1)
    })
    now = 1500
    act(() => {
      rerender(2)
    })

    expect(result.current).toBe(1)
  })

  it('reports 0 while there is no frame yet', () => {
    const { result } = renderHook(() => useFrameRate(null))
    expect(result.current).toBe(0)
  })

  it('decays to 0 once frames stop arriving, without waiting for a new frame', () => {
    let now = 0
    vi.useFakeTimers()
    vi.spyOn(performance, 'now').mockImplementation(() => now)

    const { result, rerender } = renderHook((seq: number | null) => useFrameRate(seq), {
      initialProps: null as number | null,
    })

    act(() => {
      rerender(1)
    })
    expect(result.current).toBe(1)

    // No new frame arrives (seq stays 1, so the frame-driven effect never
    // reruns), but enough time passes that the frame is outside the
    // one-second window -- the periodic check should still decay fps to 0.
    now += 2000
    act(() => {
      vi.advanceTimersByTime(2000)
    })

    expect(result.current).toBe(0)
    vi.useRealTimers()
  })
})
