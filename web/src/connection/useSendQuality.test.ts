import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { QualityLevel } from '../shared'
import { FakeDataChannel } from './testSupport/fakeDataChannel'
import { useSendQuality } from './useSendQuality'

function renderSender(channel: FakeDataChannel | null) {
  return renderHook(
    ({ level }: { level: QualityLevel }) => {
      useSendQuality(channel as unknown as RTCDataChannel | null, level)
    },
    { initialProps: { level: 'normal' } },
  )
}

describe('useSendQuality', () => {
  it('sends the level, and again only when it changes', () => {
    const channel = new FakeDataChannel()
    const { rerender } = renderSender(channel)
    rerender({ level: 'normal' })
    rerender({ level: 'frozen' })

    expect(channel.sent).toEqual([
      JSON.stringify({ type: 'quality', level: 'normal' }),
      JSON.stringify({ type: 'quality', level: 'frozen' }),
    ])
  })

  it('sends nothing without an open channel', () => {
    const channel = new FakeDataChannel()
    channel.readyState = 'connecting'
    renderSender(channel)

    expect(channel.sent).toEqual([])
    expect(() => renderSender(null)).not.toThrow()
  })
})
