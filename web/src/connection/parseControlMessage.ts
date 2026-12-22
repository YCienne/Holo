import type { ControlMessage } from '../shared'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

// Validates a raw `control` channel message. Anything unparsable,
// unknown, or the wrong shape is dropped (returns null) rather than
// guessed at (CLAUDE.md: validate every message received from the
// network before using it).
export function parseControlMessage(raw: string): ControlMessage | null {
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(data)) return null

  switch (data.type) {
    case 'hologram':
      if (data.state !== 'on' && data.state !== 'off') return null
      return { type: 'hologram', state: data.state }
    case 'quality':
      if (data.level !== 'normal' && data.level !== 'reduced' && data.level !== 'frozen') return null
      return { type: 'quality', level: data.level }
    case 'bye':
      return { type: 'bye' }
    default:
      return null
  }
}
