import { useEffect, useRef, useState } from 'react'
import type { ServerMessage } from '../shared'
import { createPeerConnection } from './createPeerConnection'
import type { DataChannels, PeerConnection } from './createPeerConnection'
import { fetchIceConfig } from './fetchIceConfig'
import { connectSignalling } from './signallingClient'
import type { SignallingClient } from './signallingClient'
import { getSignallingWebSocketUrl } from './signallingUrl'
import type { ConnectionStats } from './readConnectionStats'
import { useConnectionStats } from './useConnectionStats'

export type CallStatus =
  | 'connecting'
  | 'waiting-for-peer'
  | 'connected'
  | 'room-full'
  | 'error'
  | 'ended'

export interface CallState {
  status: CallStatus
  error: string | null
  channels: DataChannels | null
  remoteAudio: MediaStream | null
  // Refreshed every second while connected; null the rest of the time.
  stats: ConnectionStats | null
}

// Orchestrates the signalling client and the peer connection: who offers
// (whoever receives peer-joined, per docs/protocol.md), exchanging
// answers and ICE candidates, and adding the microphone's audio track.
export function useCall(code: string | null, localStream: MediaStream | null): CallState {
  const [status, setStatus] = useState<CallStatus>('connecting')
  const [error, setError] = useState<string | null>(null)
  const [channels, setChannels] = useState<DataChannels | null>(null)
  const [remoteAudio, setRemoteAudio] = useState<MediaStream | null>(null)

  // The peer connection itself lives inside the effect below; this copy only
  // exists so its stats can be read, and is set only while it is connected.
  // `status` alone isn't enough: it stays 'connected' through a brief drop
  // (WebRTC's 'disconnected'), when the last readings no longer hold.
  const [activeConnection, setActiveConnection] = useState<PeerConnection | null>(null)
  const stats = useConnectionStats(status === 'connected' ? activeConnection : null)

  // Mirrors `status` in a ref so the async message handler below can check
  // the latest value without re-subscribing every time it changes.
  const statusRef = useRef<CallStatus>(status)
  useEffect(() => {
    statusRef.current = status
  }, [status])

  useEffect(() => {
    if (!code || !localStream) return
    const roomCode = code
    const audioStream = localStream

    let cancelled = false
    let signalling: SignallingClient | null = null
    let peerConnection: PeerConnection | null = null

    async function handleMessage(message: ServerMessage): Promise<void> {
      if (!peerConnection || !signalling) return

      switch (message.type) {
        case 'peer-joined': {
          const offerSdp = await peerConnection.createOffer()
          signalling.sendOffer(offerSdp)
          break
        }
        case 'offer': {
          const answerSdp = await peerConnection.createAnswerFor(message.sdp)
          signalling.sendAnswer(answerSdp)
          break
        }
        case 'answer':
          await peerConnection.acceptAnswer(message.sdp)
          break
        case 'ice-candidate':
          await peerConnection.addIceCandidate(message.candidate)
          break
        case 'peer-left':
          setStatus('waiting-for-peer')
          break
        case 'room-full':
          setStatus('room-full')
          break
        case 'error':
          setError(message.message)
          setStatus('error')
          break
      }
    }

    async function start(): Promise<void> {
      const iceConfig = await fetchIceConfig()
      if (cancelled) return

      peerConnection = createPeerConnection(iceConfig, {
        onIceCandidate: (candidate) => {
          signalling?.sendIceCandidate(candidate.toJSON())
        },
        onConnectionStateChange: (state) => {
          setActiveConnection(state === 'connected' ? peerConnection : null)
          if (state === 'connected') setStatus('connected')
          else if (state === 'failed') {
            setError('Connection failed')
            setStatus('error')
          }
        },
        onDataChannels: (newChannels) => {
          setChannels(newChannels)
        },
        onRemoteAudio: setRemoteAudio,
      })
      peerConnection.addAudioTrack(audioStream)

      signalling = connectSignalling(getSignallingWebSocketUrl(roomCode), {
        onOpen: () => {
          setStatus('waiting-for-peer')
        },
        onMessage: (message) => {
          void handleMessage(message)
        },
        onClose: () => {
          if (statusRef.current !== 'error') setStatus('ended')
        },
      })
    }

    start().catch((startError: unknown) => {
      if (cancelled) return
      setError(startError instanceof Error ? startError.message : 'Could not start the call')
      setStatus('error')
    })

    return () => {
      cancelled = true
      signalling?.close()
      peerConnection?.close()
      setActiveConnection(null)
    }
  }, [code, localStream])

  return { status, error, channels, remoteAudio, stats }
}
