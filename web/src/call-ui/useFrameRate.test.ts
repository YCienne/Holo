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
})
