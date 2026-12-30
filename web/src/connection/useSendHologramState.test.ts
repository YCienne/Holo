import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { FakeRTCDataChannel } from './testSupport/fakeRtcPeerConnection'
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

  it('waits for the channel to open, then sends the state', () => {
    const channel = new FakeRTCDataChannel('control')
    renderHook(() => {
      useSendHologramState(channel as unknown as RTCDataChannel, false)
    })
    expect(channel.sent).toEqual([])

    channel.simulateOpen()

    expect(channel.sent).toEqual([JSON.stringify({ type: 'hologram', state: 'off' })])
  })
})
