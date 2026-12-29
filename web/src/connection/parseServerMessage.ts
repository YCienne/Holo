import type { ServerMessage } from '../shared'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// Validates a raw WebSocket text frame into a known server message.
// Anything unparsable, missing a type, carrying an unknown type, or the
// wrong shape for its type is dropped (returns null) rather than guessed
// at (CLAUDE.md: validate every message received from the network before
// using it).
export function parseServerMessage(raw: string): ServerMessage | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }

  if (!isRecord(data) || typeof data.type !== 'string') return null

  switch (data.type) {
    case 'peer-joined':
    case 'peer-left':
    case 'room-full':
      return { type: data.type }

    case 'error':
      if (typeof data.code === 'string' && typeof data.message === 'string') {
        return { type: 'error', code: data.code, message: data.message }
      }
      return null

    case 'offer':
    case 'answer':
      if (typeof data.sdp === 'string') {
        return { type: data.type, sdp: data.sdp }
      }
      return null

    case 'ice-candidate':
      // The browser's RTCIceCandidateInit has only optional fields, so we
      // can't narrow much further than "it's an object" without
      // re-declaring its whole shape here.
      if (isRecord(data.candidate)) {
        return { type: 'ice-candidate', candidate: data.candidate }
      }
      return null

    default:
      return null
  }
}
