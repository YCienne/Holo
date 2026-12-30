import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectSignalling } from './signallingClient'
import { FakeWebSocket, latestSocket } from './testSupport/fakeWebSocket'

beforeEach(() => {
  FakeWebSocket.instances = []
  vi.stubGlobal('WebSocket', FakeWebSocket)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('connectSignalling', () => {
  it('sends join as soon as the socket opens', () => {
    connectSignalling('ws://example.test/ws/ABC123', 'test-client-id', { onMessage: vi.fn() })
    const socket = latestSocket()

    socket.open()

    expect(socket.sent).toEqual([JSON.stringify({ type: 'join', clientId: 'test-client-id' })])
  })

  it('calls onOpen when the socket opens', () => {
    const onOpen = vi.fn()
    connectSignalling('ws://example.test/ws/ABC123', 'test-client-id', { onMessage: vi.fn(), onOpen })
    latestSocket().open()

    expect(onOpen).toHaveBeenCalledOnce()
  })

  it('parses and forwards valid server messages', () => {
    const onMessage = vi.fn()
    connectSignalling('ws://example.test/ws/ABC123', 'test-client-id', { onMessage })
    latestSocket().receive(JSON.stringify({ type: 'peer-joined' }))

    expect(onMessage).toHaveBeenCalledWith({ type: 'peer-joined' })
  })

  it('drops malformed server messages instead of forwarding them', () => {
    const onMessage = vi.fn()
    connectSignalling('ws://example.test/ws/ABC123', 'test-client-id', { onMessage })
    latestSocket().receive('not json')

    expect(onMessage).not.toHaveBeenCalled()
  })

  it('sends an offer, answer and ice-candidate once open', () => {
    const client = connectSignalling('ws://example.test/ws/ABC123', 'test-client-id', { onMessage: vi.fn() })
    const socket = latestSocket()
    socket.open()
    socket.sent = [] // ignore the join message sent on open

    client.sendOffer('offer-sdp')
    client.sendAnswer('answer-sdp')
    client.sendIceCandidate({ candidate: 'c', sdpMid: '0', sdpMLineIndex: 0 })

    expect(socket.sent).toEqual([
      JSON.stringify({ type: 'offer', sdp: 'offer-sdp' }),
      JSON.stringify({ type: 'answer', sdp: 'answer-sdp' }),
      JSON.stringify({ type: 'ice-candidate', candidate: { candidate: 'c', sdpMid: '0', sdpMLineIndex: 0 } }),
    ])
  })

  it('does not send while the socket is not open', () => {
    const client = connectSignalling('ws://example.test/ws/ABC123', 'test-client-id', { onMessage: vi.fn() })
    const socket = latestSocket()

    client.sendOffer('offer-sdp')

    expect(socket.sent).toEqual([])
  })

  it('calls onClose when the socket closes', () => {
    const onClose = vi.fn()
    const client = connectSignalling('ws://example.test/ws/ABC123', 'test-client-id', { onMessage: vi.fn(), onClose })

    client.close()

    expect(onClose).toHaveBeenCalledOnce()
  })
})
