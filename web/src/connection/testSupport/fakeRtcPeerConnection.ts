// A minimal stand-in for the browser's RTCPeerConnection, used only by
// this module's own tests -- jsdom has no real WebRTC implementation.
export class FakeRTCPeerConnection {
  static instances: FakeRTCPeerConnection[] = []

  config: RTCConfiguration
  localDescription: RTCSessionDescriptionInit | null = null
  remoteDescription: RTCSessionDescriptionInit | null = null
  connectionState: RTCPeerConnectionState = 'new'
  addedTracks: MediaStreamTrack[] = []
  onicecandidate: ((event: { candidate: RTCIceCandidate | null }) => void) | null = null
  onconnectionstatechange: (() => void) | null = null

  constructor(config: RTCConfiguration) {
    this.config = config
    FakeRTCPeerConnection.instances.push(this)
  }

  createOffer(): Promise<RTCSessionDescriptionInit> {
    return Promise.resolve({ type: 'offer', sdp: 'fake-offer-sdp' })
  }

  createAnswer(): Promise<RTCSessionDescriptionInit> {
    return Promise.resolve({ type: 'answer', sdp: 'fake-answer-sdp' })
  }

  setLocalDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.localDescription = description
    return Promise.resolve()
  }

  setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.remoteDescription = description
    return Promise.resolve()
  }

  addIceCandidate(): Promise<void> {
    return Promise.resolve()
  }

  addTrack(track: MediaStreamTrack): void {
    this.addedTracks.push(track)
  }

  close(): void {
    this.connectionState = 'closed'
  }
}

export function latestPeerConnection(): FakeRTCPeerConnection {
  const pc = FakeRTCPeerConnection.instances.at(-1)
  if (!pc) throw new Error('no FakeRTCPeerConnection was created')
  return pc
}
