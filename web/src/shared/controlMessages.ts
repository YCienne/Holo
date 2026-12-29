// Messages carried on the `control` data channel (ordered, reliable).
// Mirrors docs/protocol.md.

export interface HologramMessage {
  type: 'hologram'
  state: 'on' | 'off'
}

// The steps of the weak network ladder that can be sent. Reconnecting and
// Ended aren't here because the channel may not work by then.
export type QualityLevel = 'normal' | 'reduced' | 'frozen'

// What the sender is now sending, not a request to the other side.
export interface QualityMessage {
  type: 'quality'
  level: QualityLevel
}

export interface ByeMessage {
  type: 'bye'
}

export type ControlMessage = HologramMessage | QualityMessage | ByeMessage
