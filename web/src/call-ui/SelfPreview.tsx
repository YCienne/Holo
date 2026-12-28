import { useEffect } from 'react'
import type { RefObject } from 'react'

export interface SelfPreviewProps {
  videoRef: RefObject<HTMLVideoElement | null>
  stream: MediaStream | null
}

// Small, corner-positioned, mirrored like a selfie camera (behaviour target).
export function SelfPreview({ videoRef, stream }: SelfPreviewProps) {
  // Attached here, next to the <video>, so it runs when the element mounts
  // as well as when the stream changes. In a call the camera is usually
  // ready first, while the waiting screen (which has no preview) is up.
  useEffect(() => {
    const video = videoRef.current
    if (video) video.srcObject = stream
  }, [videoRef, stream])

  return (
    <div className="self-preview">
      <video ref={videoRef} className="self-preview__video" autoPlay playsInline muted />
    </div>
  )
}
