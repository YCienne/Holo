import { useEffect, useRef } from 'react'
import { useCamera } from './media'
import './App.css'

function App() {
  const { stream, status, error } = useCamera()
  const videoRef = useRef<HTMLVideoElement>(null)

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
      {error && <p className="camera-preview__error">Camera error: {error}</p>}
      {/* Mirrored like a selfie camera, per the self-preview behaviour target. */}
      <video ref={videoRef} className="camera-preview__video" autoPlay playsInline muted />
    </main>
  )
}

export default App
