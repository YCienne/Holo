import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useReceivedHologramState } from './useReceivedHologramState'

type MessageListener = (event: { data: unknown }) => void

class FakeDataChannel {
  private listeners: Partial<Record<string, MessageListener[]>> = {}

  addEventListener(type: string, listener: MessageListener): void {
    const forType = (this.listeners[type] ??= [])
    forType.push(listener)
  }

  removeEventListener(type: string, listener: MessageListener): void {
    this.listeners[type] = (this.listeners[type] ?? []).filter((candidate) => candidate !== listener)
  }

  dispatch(data: unknown): void {
    for (const listener of this.listeners.message ?? []) listener({ data })
  }
}

describe('useReceivedHologramState', () => {
  it('defaults to on when there is no channel', () => {
    const { result } = renderHook(() => useReceivedHologramState(null))
    expect(result.current).toBe('on')
  })

  it('switches to off when the peer sends hologram: off', () => {
    const channel = new FakeDataChannel()
    const { result } = renderHook(() =>
      useReceivedHologramState(channel as unknown as RTCDataChannel),
    )

    act(() => {
      channel.dispatch(JSON.stringify({ type: 'hologram', state: 'off' }))
    })

    expect(result.current).toBe('off')
  })

  it('switches back to on when the peer sends hologram: on', () => {
    const channel = new FakeDataChannel()
    const { result } = renderHook(() =>
      useReceivedHologramState(channel as unknown as RTCDataChannel),
    )

    act(() => {
      channel.dispatch(JSON.stringify({ type: 'hologram', state: 'off' }))
    })
    act(() => {
      channel.dispatch(JSON.stringify({ type: 'hologram', state: 'on' }))
    })

    expect(result.current).toBe('on')
  })

  it('ignores unrelated control messages', () => {
    const channel = new FakeDataChannel()
    const { result } = renderHook(() =>
      useReceivedHologramState(channel as unknown as RTCDataChannel),
    )

    act(() => {
      channel.dispatch(JSON.stringify({ type: 'bye' }))
    })

    expect(result.current).toBe('on')
  })

  it('resets to on when given a new channel', () => {
    const channelA = new FakeDataChannel()
    const { result, rerender } = renderHook(
      ({ channel }: { channel: RTCDataChannel | null }) => useReceivedHologramState(channel),
      { initialProps: { channel: channelA as unknown as RTCDataChannel } },
    )

    act(() => {
      channelA.dispatch(JSON.stringify({ type: 'hologram', state: 'off' }))
    })
    expect(result.current).toBe('off')

    const channelB = new FakeDataChannel()
    rerender({ channel: channelB as unknown as RTCDataChannel })

    expect(result.current).toBe('on')
  })
})
