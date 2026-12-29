import { useEffect, useState } from 'react'
import type { DataChannels, PeerConnection } from './createPeerConnection'
import type { ConnectionStats } from './readConnectionStats'
import { startCallSession } from './startCallSession'
import type { CallStatus } from './startCallSession'
import { useConnectionStats } from './useConnectionStats'

export type { CallStatus }

export interface CallState {
  status: CallStatus
  error: string | null
  channels: DataChannels | null
  remoteAudio: MediaStream | null
  // Refreshed every second while connected; null the rest of the time.
  stats: ConnectionStats | null
}

// Runs a call for as long as the component is shown, and exposes its state to
// React. The call itself, including reconnecting, is in startCallSession.
export function useCall(code: string | null, localStream: MediaStream | null): CallState {
  const [status, setStatus] = useState<CallStatus>('connecting')
  const [error, setError] = useState<string | null>(null)
  const [channels, setChannels] = useState<DataChannels | null>(null)
  const [remoteAudio, setRemoteAudio] = useState<MediaStream | null>(null)
  const [activeConnection, setActiveConnection] = useState<PeerConnection | null>(null)
  const stats = useConnectionStats(activeConnection)

  useEffect(() => {
    if (!code || !localStream) return

    const session = startCallSession(code, localStream, {
      onStatus: (newStatus, newError) => {
        setStatus(newStatus)
        setError(newError ?? null)
      },
      onChannels: setChannels,
      onRemoteAudio: setRemoteAudio,
      onActiveConnection: setActiveConnection,
    })

    return () => {
      session.close()
      setActiveConnection(null)
    }
  }, [code, localStream])

  return { status, error, channels, remoteAudio, stats }
}
