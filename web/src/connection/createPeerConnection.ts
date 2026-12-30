import { rememberControlMessages } from './controlMessages'
import { readConnectionStats } from './readConnectionStats'
import type { ConnectionStats } from './readConnectionStats'

export interface DataChannels {
  movement: RTCDataChannel
  control: RTCDataChannel
}

export interface PeerConnectionHandlers {
  onIceCandidate: (candidate: RTCIceCandidate) => void
  onConnectionStateChange: (state: RTCPeerConnectionState) => void
  // Called once both channels are available, whichever side created them:
  // the offering side creates them before sending its offer; the
  // answering side only ever receives them via `ondatachannel`.
  onDataChannels: (channels: DataChannels) => void
  // The other person's voice.
  onRemoteAudio: (stream: MediaStream) => void
}

export interface PeerConnection {
  createOffer(): Promise<string>
  createAnswerFor(remoteSdp: string): Promise<string>
  acceptAnswer(remoteSdp: string): Promise<void>
  addIceCandidate(candidate: RTCIceCandidateInit): Promise<void>
  addAudioTrack(stream: MediaStream): void
  readStats(): Promise<ConnectionStats>
  close(): void
}

// Wraps the browser's RTCPeerConnection so the rest of the app only deals
// in SDP strings and ICE candidate inits, not the full WebRTC API.
export function createPeerConnection(
  config: RTCConfiguration,
  handlers: PeerConnectionHandlers,
): PeerConnection {
  const pc = new RTCPeerConnection(config)
  const channels: Partial<DataChannels> = {}

  function noteChannel(channel: RTCDataChannel): void {
    if (channel.label === 'movement') channels.movement = channel
    else if (channel.label === 'control') {
      channels.control = channel
      rememberControlMessages(channel)
    }

    if (channels.movement && channels.control) {
      handlers.onDataChannels({ movement: channels.movement, control: channels.control })
    }
  }

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      handlers.onIceCandidate(event.candidate)
    }
  }
  pc.onconnectionstatechange = () => {
    handlers.onConnectionStateChange(pc.connectionState)
  }
  pc.ondatachannel = (event) => {
    noteChannel(event.channel)
  }
  pc.ontrack = (event) => {
    // Audio is the only track kind either side ever sends.
    if (event.track.kind !== 'audio') return
    handlers.onRemoteAudio(event.streams.at(0) ?? new MediaStream([event.track]))
  }

  return {
    async createOffer() {
      // The offering side creates both channels before the offer: their
      // existence and configuration are negotiated as part of the SDP.
      noteChannel(pc.createDataChannel('movement', { ordered: false, maxRetransmits: 0 }))
      noteChannel(pc.createDataChannel('control', { ordered: true }))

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
    async readStats() {
      return readConnectionStats(await pc.getStats())
    },
    close() {
      pc.close()
    },
  }
}
