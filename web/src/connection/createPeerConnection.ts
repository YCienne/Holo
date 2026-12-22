export interface PeerConnectionHandlers {
  onIceCandidate: (candidate: RTCIceCandidate) => void
  onConnectionStateChange: (state: RTCPeerConnectionState) => void
}

export interface PeerConnection {
  createOffer(): Promise<string>
  createAnswerFor(remoteSdp: string): Promise<string>
  acceptAnswer(remoteSdp: string): Promise<void>
  addIceCandidate(candidate: RTCIceCandidateInit): Promise<void>
  addAudioTrack(stream: MediaStream): void
  close(): void
}

// Wraps the browser's RTCPeerConnection so the rest of the app only deals
// in SDP strings and ICE candidate inits, not the full WebRTC API.
export function createPeerConnection(
  config: RTCConfiguration,
  handlers: PeerConnectionHandlers,
): PeerConnection {
  const pc = new RTCPeerConnection(config)

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      handlers.onIceCandidate(event.candidate)
    }
  }
  pc.onconnectionstatechange = () => {
    handlers.onConnectionStateChange(pc.connectionState)
  }

  return {
    async createOffer() {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      return offer.sdp ?? ''
    },
    async createAnswerFor(remoteSdp) {
      await pc.setRemoteDescription({ type: 'offer', sdp: remoteSdp })
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      return answer.sdp ?? ''
    },
    async acceptAnswer(remoteSdp) {
      await pc.setRemoteDescription({ type: 'answer', sdp: remoteSdp })
    },
    async addIceCandidate(candidate) {
      await pc.addIceCandidate(candidate)
    },
    addAudioTrack(stream) {
      // Camera video must never leave this device (CLAUDE.md non-negotiable
      // #1): only ever add the stream's audio tracks, even if a stream
      // carrying other track kinds were passed in by mistake.
      for (const track of stream.getAudioTracks()) {
        pc.addTrack(track, stream)
      }
    },
    close() {
      pc.close()
    },
  }
}
