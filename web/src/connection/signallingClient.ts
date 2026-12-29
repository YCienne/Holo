import type { ServerMessage } from '../shared'
import { parseServerMessage } from './parseServerMessage'

export interface SignallingClientHandlers {
  onMessage: (message: ServerMessage) => void
  onOpen?: () => void
  onClose?: () => void
}

export interface SignallingClient {
  sendOffer(sdp: string): void
  sendAnswer(sdp: string): void
  sendIceCandidate(candidate: RTCIceCandidateInit): void
  close(): void
}

// Connects to /ws/{code} and sends `join` as soon as the socket opens
// (docs/protocol.md: joining is an explicit message, not implied by just
// connecting).
export function connectSignalling(
  url: string,
  clientId: string,
  handlers: SignallingClientHandlers,
): SignallingClient {
  const socket = new WebSocket(url)

  socket.addEventListener('open', () => {
    socket.send(JSON.stringify({ type: 'join', clientId }))
    handlers.onOpen?.()
  })

  socket.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (typeof event.data !== 'string') return
    const message = parseServerMessage(event.data)
    if (message) {
      handlers.onMessage(message)
    }
  })

  socket.addEventListener('close', () => {
    handlers.onClose?.()
  })

  function sendIfOpen(payload: unknown): void {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload))
    }
  }

  return {
    sendOffer(sdp) {
      sendIfOpen({ type: 'offer', sdp })
    },
    sendAnswer(sdp) {
      sendIfOpen({ type: 'answer', sdp })
    },
    sendIceCandidate(candidate) {
      sendIfOpen({ type: 'ice-candidate', candidate })
    },
    close() {
      socket.close()
    },
  }
}
