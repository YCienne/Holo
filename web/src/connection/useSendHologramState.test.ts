import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useSendHologramState } from './useSendHologramState'

function fakeOpenChannel(): RTCDataChannel {
  return { readyState: 'open', send: vi.fn() } as unknown as RTCDataChannel
}

describe('useSendHologramState', () => {
  it('sends hologram: off when turned off', () => {
    const channel = fakeOpenChannel()
    renderHook(() => {
      useSendHologramState(channel, false)
    })

    expect(channel.send).toHaveBeenCalledWith(JSON.stringify({ type: 'hologram', state: 'off' }))
  })

  it('sends hologram: on when turned on', () => {
    const channel = fakeOpenChannel()
    renderHook(() => {
      useSendHologramState(channel, true)
    })

    expect(channel.send).toHaveBeenCalledWith(JSON.stringify({ type: 'hologram', state: 'on' }))
  })

  it('sends again when the state changes', () => {
    const channel = fakeOpenChannel()
    const { rerender } = renderHook(
      ({ on }: { on: boolean }) => {
        useSendHologramState(channel, on)
      },
      { initialProps: { on: true } },
    )

    rerender({ on: false })

    expect(channel.send).toHaveBeenNthCalledWith(1, JSON.stringify({ type: 'hologram', state: 'on' }))
    expect(channel.send).toHaveBeenNthCalledWith(2, JSON.stringify({ type: 'hologram', state: 'off' }))
  })

  it('does not send when there is no channel', () => {
    expect(() => {
      renderHook(() => {
        useSendHologramState(null, false)
      })
    }).not.toThrow()
  })

  it('does not send when the channel is not open yet', () => {
    const channel = { readyState: 'connecting', send: vi.fn() } as unknown as RTCDataChannel
    renderHook(() => {
      useSendHologramState(channel, false)
    })

    expect(channel.send).not.toHaveBeenCalled()
  })
})
