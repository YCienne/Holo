// Messages carried on the `control` data channel (ordered, reliable).
// Mirrors docs/protocol.md.

export interface HologramMessage {
  type: 'hologram'
  state: 'on' | 'off'
}

export interface QualityMessage {
  type: 'quality'
  level: 'normal' | 'reduced' | 'frozen'
}

export interface ByeMessage {
  type: 'bye'
}

export type ControlMessage = HologramMessage | QualityMessage | ByeMessage
