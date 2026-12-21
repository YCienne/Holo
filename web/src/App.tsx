import { useEffect, useRef } from 'react'
import { AvatarScene } from './avatar'
import { FrameRateCounter, SelfPreview, useFrameRate } from './call-ui'
import { useCamera } from './media'
import { usePoseFrame } from './tracking'
import './App.css'

function App() {
  const { stream, status, error } = useCamera()
  const videoRef = useRef<HTMLVideoElement>(null)
  const tracking = usePoseFrame(videoRef, status === 'ready')
  const fps = useFrameRate(tracking.frame?.seq ?? null)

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
      <AvatarScene poseFrame={tracking.frame} />
      <FrameRateCounter fps={fps} />
      <SelfPreview videoRef={videoRef} />
    </main>
  )
}

export default App
