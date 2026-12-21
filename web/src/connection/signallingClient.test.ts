import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectSignalling } from './signallingClient'

type Listener = (event: { data?: unknown }) => void

class FakeWebSocket {
  static OPEN = 1
  static CONNECTING = 0
  static CLOSED = 3
  static instances: FakeWebSocket[] = []

  readyState = FakeWebSocket.CONNECTING
  sent: string[] = []
  url: string
  private listeners: Record<string, Listener[]> = {}

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  addEventListener(type: string, listener: Listener): void {
    const forType = (this.listeners[type] ??= [])
    forType.push(listener)
  }

  send(data: string): void {
    this.sent.push(data)
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED
    this.dispatch('close', {})
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN
    this.dispatch('open', {})
  }

  receive(data: unknown): void {
    this.dispatch('message', { data })
  }

  private dispatch(type: string, event: { data?: unknown }): void {
    for (const listener of this.listeners[type] ?? []) listener(event)
  }
}

function latestSocket(): FakeWebSocket {
  const socket = FakeWebSocket.instances.at(-1)
  if (!socket) throw new Error('no FakeWebSocket was created')
  return socket
}

beforeEach(() => {
  FakeWebSocket.instances = []
  vi.stubGlobal('WebSocket', FakeWebSocket)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('connectSignalling', () => {
  it('sends join as soon as the socket opens', () => {
    connectSignalling('ws://example.test/ws/ABC123', { onMessage: vi.fn() })
    const socket = latestSocket()

    socket.open()

    expect(socket.sent).toEqual([JSON.stringify({ type: 'join' })])
  })

  it('calls onOpen when the socket opens', () => {
    const onOpen = vi.fn()
    connectSignalling('ws://example.test/ws/ABC123', { onMessage: vi.fn(), onOpen })
    latestSocket().open()

    expect(onOpen).toHaveBeenCalledOnce()
  })

  it('parses and forwards valid server messages', () => {
    const onMessage = vi.fn()
    connectSignalling('ws://example.test/ws/ABC123', { onMessage })
    latestSocket().receive(JSON.stringify({ type: 'peer-joined' }))

    expect(onMessage).toHaveBeenCalledWith({ type: 'peer-joined' })
  })

  it('drops malformed server messages instead of forwarding them', () => {
    const onMessage = vi.fn()
    connectSignalling('ws://example.test/ws/ABC123', { onMessage })
    latestSocket().receive('not json')

    expect(onMessage).not.toHaveBeenCalled()
  })

  it('sends an offer, answer and ice-candidate once open', () => {
    const client = connectSignalling('ws://example.test/ws/ABC123', { onMessage: vi.fn() })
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
    const client = connectSignalling('ws://example.test/ws/ABC123', { onMessage: vi.fn() })
    const socket = latestSocket()

    client.sendOffer('offer-sdp')

    expect(socket.sent).toEqual([])
  })

  it('calls onClose when the socket closes', () => {
    const onClose = vi.fn()
    const client = connectSignalling('ws://example.test/ws/ABC123', { onMessage: vi.fn(), onClose })

    client.close()

    expect(onClose).toHaveBeenCalledOnce()
  })
})
