import { describe, expect, it } from 'vitest'
import { FakeDataChannel } from './testSupport/fakeDataChannel'
import { sendBye } from './sendBye'

describe('sendBye', () => {
  it('sends a bye message over an open channel', () => {
    const channel = new FakeDataChannel()
    sendBye(channel as unknown as RTCDataChannel)

    expect(channel.sent).toEqual([JSON.stringify({ type: 'bye' })])
  })

  it('does nothing when there is no channel', () => {
    expect(() => {
      sendBye(null)
    }).not.toThrow()
  })

  it('does nothing when the channel is not open', () => {
    const channel = new FakeDataChannel()
    channel.readyState = 'connecting'
    sendBye(channel as unknown as RTCDataChannel)

    expect(channel.sent).toEqual([])
  })
})
