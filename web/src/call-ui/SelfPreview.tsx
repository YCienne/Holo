import type { RefObject } from 'react'

export interface SelfPreviewProps {
  videoRef: RefObject<HTMLVideoElement | null>
}

// Small, corner-positioned, mirrored like a selfie camera (behaviour target).
export function SelfPreview({ videoRef }: SelfPreviewProps) {
  return (
    <div className="self-preview">
      <video ref={videoRef} className="self-preview__video" autoPlay playsInline muted />
    </div>
  )
}
