// A minimal stand-in for the browser's RTCPeerConnection and
// RTCDataChannel, used only by this module's own tests -- jsdom has no
// real WebRTC implementation.
export class FakeRTCDataChannel {
  label: string
  readyState: RTCDataChannelState = 'connecting'
  ordered: boolean
  maxRetransmits: number | null
  sent: unknown[] = []
  onmessage: ((event: { data: unknown }) => void) | null = null
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null

  constructor(label: string, options?: RTCDataChannelInit) {
    this.label = label
    this.ordered = options?.ordered ?? true
    this.maxRetransmits = options?.maxRetransmits ?? null
  }

  send(data: unknown): void {
    this.sent.push(data)
  }

  close(): void {
    this.readyState = 'closed'
    this.onclose?.()
  }

  simulateOpen(): void {
    this.readyState = 'open'
    this.onopen?.()
  }

  simulateMessage(data: unknown): void {
    this.onmessage?.({ data })
  }
}

export class FakeRTCPeerConnection {
  static instances: FakeRTCPeerConnection[] = []

  config: RTCConfiguration
  localDescription: RTCSessionDescriptionInit | null = null
  remoteDescription: RTCSessionDescriptionInit | null = null
  connectionState: RTCPeerConnectionState = 'new'
  addedTracks: MediaStreamTrack[] = []
  createdDataChannels: FakeRTCDataChannel[] = []
  onicecandidate: ((event: { candidate: RTCIceCandidate | null }) => void) | null = null
  onconnectionstatechange: (() => void) | null = null
  ondatachannel: ((event: { channel: FakeRTCDataChannel }) => void) | null = null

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

  createDataChannel(label: string, options?: RTCDataChannelInit): FakeRTCDataChannel {
    const channel = new FakeRTCDataChannel(label, options)
    this.createdDataChannels.push(channel)
    return channel
  }

  // Test helper simulating the other side creating a channel that arrives
  // here via `ondatachannel`, the way a real answering peer receives
  // channels the offering peer created.
  simulateIncomingDataChannel(channel: FakeRTCDataChannel): void {
    this.ondatachannel?.({ channel })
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
