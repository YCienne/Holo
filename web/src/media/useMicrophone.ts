import { useEffect, useRef, useState } from 'react'

// There is no observable 'idle' phase: the hook starts requesting the
// microphone as soon as it mounts, so 'requesting' is also its initial state.
export type MicrophoneStatus = 'requesting' | 'ready' | 'error'

export interface MicrophoneState {
  stream: MediaStream | null
  status: MicrophoneStatus
  error: string | null
}

// Separate from the camera (CLAUDE.md: "media/ # camera and microphone"
// are two distinct capture concerns): the resulting stream's audio track
// is what `connection` adds to the peer connection, never anything from
// the camera.
export function useMicrophone(): MicrophoneState {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [status, setStatus] = useState<MicrophoneStatus>('requesting')
  const [error, setError] = useState<string | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  useEffect(() => {
    let cancelled = false

    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((mediaStream) => {
        if (cancelled) {
          mediaStream.getTracks().forEach((track) => {
            track.stop()
          })
          return
        }
        streamRef.current = mediaStream
        setStream(mediaStream)
        setStatus('ready')
      })
      .catch((microphoneError: unknown) => {
        if (cancelled) return
        setError(
          microphoneError instanceof Error ? microphoneError.message : 'Could not access the microphone',
        )
        setStatus('error')
      })

    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((track) => {
        track.stop()
      })
      streamRef.current = null
    }
  }, [])

  return { stream, status, error }
}
