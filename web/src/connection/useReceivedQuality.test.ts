import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { FakeDataChannel } from './testSupport/fakeDataChannel'
import { useReceivedQuality } from './useReceivedQuality'

function renderReceiver(channel: FakeDataChannel) {
  return renderHook(
    ({ current }: { current: FakeDataChannel }) => useReceivedQuality(current as unknown as RTCDataChannel),
    { initialProps: { current: channel } },
  )
}

function receive(channel: FakeDataChannel, message: unknown): void {
  act(() => {
    channel.dispatch(JSON.stringify(message))
  })
}

describe('useReceivedQuality', () => {
  it('is normal until told otherwise, then follows the messages', () => {
    const channel = new FakeDataChannel()
    const { result } = renderReceiver(channel)
    expect(result.current).toBe('normal')

    receive(channel, { type: 'quality', level: 'frozen' })
    expect(result.current).toBe('frozen')

    receive(channel, { type: 'quality', level: 'reduced' })
    expect(result.current).toBe('reduced')
  })

  it('ignores other messages and unknown levels', () => {
    const channel = new FakeDataChannel()
    const { result } = renderReceiver(channel)
    receive(channel, { type: 'quality', level: 'frozen' })

    receive(channel, { type: 'hologram', state: 'on' })
    receive(channel, { type: 'quality', level: 'perfect' })

    expect(result.current).toBe('frozen')
  })

  it('goes back to normal on a new channel', () => {
    const channel = new FakeDataChannel()
    const { result, rerender } = renderReceiver(channel)
    receive(channel, { type: 'quality', level: 'frozen' })

    rerender({ current: new FakeDataChannel() })

    expect(result.current).toBe('normal')
  })
})
