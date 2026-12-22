import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { FakeDataChannel } from './testSupport/fakeDataChannel'
import { useReceivedBye } from './useReceivedBye'

describe('useReceivedBye', () => {
  it('starts false', () => {
    const channel = new FakeDataChannel()
    const { result } = renderHook(() => useReceivedBye(channel as unknown as RTCDataChannel))
    expect(result.current).toBe(false)
  })

  it('becomes true once the peer sends bye', () => {
    const channel = new FakeDataChannel()
    const { result } = renderHook(() => useReceivedBye(channel as unknown as RTCDataChannel))

    act(() => {
      channel.dispatch(JSON.stringify({ type: 'bye' }))
    })

    expect(result.current).toBe(true)
  })

  it('ignores unrelated control messages', () => {
    const channel = new FakeDataChannel()
    const { result } = renderHook(() => useReceivedBye(channel as unknown as RTCDataChannel))

    act(() => {
      channel.dispatch(JSON.stringify({ type: 'hologram', state: 'off' }))
    })

    expect(result.current).toBe(false)
  })

  it('returns false when there is no channel', () => {
    const { result } = renderHook(() => useReceivedBye(null))
    expect(result.current).toBe(false)
  })
})
