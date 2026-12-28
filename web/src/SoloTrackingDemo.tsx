import { useEffect, useRef } from 'react'
import { AvatarScene } from './avatar'
import { FrameRateCounter, SelfPreview, useFrameRate } from './call-ui'
import { useCamera } from './media'
import { usePoseFrame } from './tracking'
import './App.css'

// Phase 1's gate: "the avatar follows me smoothly on my PC" -- a solo,
// single-browser demo of tracking and retargeting, kept around (reachable
// via ?mode=solo) once Phase 2's real call flow became the default.
function SoloTrackingDemo() {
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
      <AvatarScene poseFrameRef={tracking.frameRef} />
      <FrameRateCounter fps={fps} />
      <SelfPreview videoRef={videoRef} />
    </main>
  )
}

export default SoloTrackingDemo
