import { useEffect, useRef, useState } from 'react'

// There is no observable 'idle' phase: the hook starts requesting the
// camera as soon as it mounts, so 'requesting' is also its initial state.
export type CameraStatus = 'requesting' | 'ready' | 'error'

export interface CameraState {
  stream: MediaStream | null
  status: CameraStatus
  error: string | null
}

// Camera video never leaves this device: this hook only ever returns the
// local MediaStream for an on-screen preview. Nothing here sends it anywhere.
export function useCamera(): CameraState {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [status, setStatus] = useState<CameraStatus>('requesting')
  const [error, setError] = useState<string | null>(null)
  const streamRef = useRef<MediaStream | null>(null)

  useEffect(() => {
    let cancelled = false

    navigator.mediaDevices
      .getUserMedia({ video: true })
      .then((mediaStream) => {
        if (cancelled) {
          // The component unmounted while the permission prompt was open.
          // Stop the tracks immediately so the camera light turns off.
          mediaStream.getTracks().forEach((track) => {
            track.stop()
          })
          return
        }
        streamRef.current = mediaStream
        setStream(mediaStream)
        setStatus('ready')
      })
      .catch((cameraError: unknown) => {
        if (cancelled) return
        setError(cameraError instanceof Error ? cameraError.message : 'Could not access the camera')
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
