import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { QualityLevel } from '../shared'
import { FakeRTCDataChannel } from './testSupport/fakeRtcPeerConnection'
import { useSendQuality } from './useSendQuality'

function renderSender(channel: FakeRTCDataChannel | null) {
  return renderHook(
    ({ level }: { level: QualityLevel }) => {
      useSendQuality(channel as unknown as RTCDataChannel | null, level)
    },
    { initialProps: { level: 'normal' } },
  )
}

describe('useSendQuality', () => {
  it('sends the level, and again only when it changes', () => {
    const channel = new FakeRTCDataChannel('control')
    channel.readyState = 'open'
    const { rerender } = renderSender(channel)
    rerender({ level: 'normal' })
    rerender({ level: 'frozen' })

    expect(channel.sent).toEqual([
      JSON.stringify({ type: 'quality', level: 'normal' }),
      JSON.stringify({ type: 'quality', level: 'frozen' }),
    ])
  })

  it('waits for the channel to open, then sends only the current level', () => {
    const channel = new FakeRTCDataChannel('control')
    const { rerender } = renderSender(channel)
    rerender({ level: 'frozen' })
    expect(channel.sent).toEqual([])

    channel.simulateOpen()

    expect(channel.sent).toEqual([JSON.stringify({ type: 'quality', level: 'frozen' })])
  })

  it('does nothing without a channel', () => {
    expect(() => renderSender(null)).not.toThrow()
  })
})
