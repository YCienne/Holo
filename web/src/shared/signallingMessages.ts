// Mirrors the WebSocket messages in docs/protocol.md. `connection` is
// responsible for sending, parsing and validating these; this file only
// holds their shapes.

export interface JoinMessage {
  type: 'join'
  // Random, made for one call; see docs/protocol.md.
  clientId: string
}

export interface PeerJoinedMessage {
  type: 'peer-joined'
}

export interface PeerLeftMessage {
  type: 'peer-left'
}

export interface RoomFullMessage {
  type: 'room-full'
}

export interface ErrorMessage {
  type: 'error'
  code: string
  message: string
}

export interface OfferMessage {
  type: 'offer'
  sdp: string
}

export interface AnswerMessage {
  type: 'answer'
  sdp: string
}

export interface IceCandidateMessage {
  type: 'ice-candidate'
  candidate: RTCIceCandidateInit
}

// Sent by this client to the server.
export type ClientMessage = JoinMessage | OfferMessage | AnswerMessage | IceCandidateMessage

// Sent by the server to this client.
export type ServerMessage =
  | PeerJoinedMessage
  | PeerLeftMessage
  | RoomFullMessage
  | ErrorMessage
  | OfferMessage
  | AnswerMessage
  | IceCandidateMessage
