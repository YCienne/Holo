import { useEffect, useRef } from 'react'
import { AvatarScene } from './avatar'
import { useCamera } from './media'
import { usePoseFrame } from './tracking'
import './App.css'

function App() {
  const { stream, status, error } = useCamera()
  const videoRef = useRef<HTMLVideoElement>(null)
  const tracking = usePoseFrame(videoRef, status === 'ready')

  useEffect(() => {
    const video = videoRef.current
    if (video) {
      video.srcObject = stream
    }
  }, [stream])

  return (
    <main className="camera-preview">
      <h1>Holo</h1>
      <p>Camera status: {status}</p>
      <p>Tracking status: {tracking.status}</p>
      {error && <p className="camera-preview__error">Camera error: {error}</p>}
      {tracking.error && <p className="camera-preview__error">Tracking error: {tracking.error}</p>}
      {/* Mirrored like a selfie camera, per the self-preview behaviour target. */}
      <video ref={videoRef} className="camera-preview__video" autoPlay playsInline muted />
      <AvatarScene poseFrame={tracking.frame} />
    </main>
  )
}

export default App
