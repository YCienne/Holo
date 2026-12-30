import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { rememberControlMessages, subscribeToControlMessages } from './controlMessages'
import { useReceivedBye } from './useReceivedBye'
import { useReceivedHologramState } from './useReceivedHologramState'
import { useReceivedQuality } from './useReceivedQuality'

function createChannel() {
  const target = new EventTarget()
  const channel = target as unknown as RTCDataChannel
  const receive = (message: unknown) => {
    target.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }))
  }
  return { channel, receive }
}

describe('control messages that arrive before the app is listening', () => {
  it('reach the hooks once they subscribe', () => {
    const { channel, receive } = createChannel()
    rememberControlMessages(channel)
    receive({ type: 'hologram', state: 'off' })
    receive({ type: 'quality', level: 'reduced' })
    receive({ type: 'bye' })

    expect(renderHook(() => useReceivedHologramState(channel)).result.current).toBe('off')
    expect(renderHook(() => useReceivedQuality(channel)).result.current).toBe('reduced')
    expect(renderHook(() => useReceivedBye(channel)).result.current).toBe(true)
  })

  it('are replaced by newer ones of the same type', () => {
    const { channel, receive } = createChannel()
    rememberControlMessages(channel)
    receive({ type: 'hologram', state: 'off' })
    receive({ type: 'hologram', state: 'on' })

    const onMessage = vi.fn()
    subscribeToControlMessages(channel, onMessage)
    expect(onMessage).toHaveBeenCalledExactlyOnceWith({ type: 'hologram', state: 'on' })
  })

  it('are followed by new ones until unsubscribed, with invalid ones dropped', () => {
    const { channel, receive } = createChannel()
    rememberControlMessages(channel)
    const { result, unmount } = renderHook(() => useReceivedHologramState(channel))
    act(() => {
      receive({ type: 'hologram', state: 'off' })
      receive({ type: 'hologram', state: 'sideways' })
    })
    expect(result.current).toBe('off')
    unmount()

    const onMessage = vi.fn()
    subscribeToControlMessages(channel, onMessage)()
    onMessage.mockClear()
    receive({ type: 'bye' })
    expect(onMessage).not.toHaveBeenCalled()
  })
})
