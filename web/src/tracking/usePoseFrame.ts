import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { PoseFrame } from '../shared'
import { buildPoseFrame } from './poseFrame'
import type { FaceReading } from './poseFrame'
import { startDetector } from './startDetector'
import type { Detector } from './startDetector'

export type PoseTrackingStatus = 'loading' | 'tracking' | 'error'

export interface PoseTrackingState {
  status: PoseTrackingStatus
  frame: PoseFrame | null
  // Mirrors `frame`, updated in the same place, for a consumer (AvatarScene)
  // that reads the latest frame on its own render loop (R3F's useFrame)
  // rather than needing a React re-render for every single one.
  frameRef: RefObject<PoseFrame | null>
  error: string | null
}

// Tracking produces many frames a second, and logging every one would flood
// the console. This just throttles what we print, not the tracking itself.
const LOG_INTERVAL_MS = 500

// Off by default: printing the full PoseFrame -- joint positions, head
// orientation, every face blendshape score -- would otherwise be readable
// to anyone with console access (devtools, a browser extension, remote
// debugging) for as long as the hologram is on. CLAUDE.md's "no movement
// data or audio is ever stored" rule is about persistence, not logging,
// but this sits uneasily next to it regardless. Opt in locally via .env
// (VITE_DEBUG_TRACKING_LOG=true) when actually debugging tracking output.
// Read fresh at each check (not hoisted into a module-level constant,
// matching connection/signallingUrl.ts's own convention) so tests can
// control it with vi.stubEnv without needing to reset/re-import the module.
function debugTrackingLogEnabled(): boolean {
  return import.meta.env.VITE_DEBUG_TRACKING_LOG === 'true'
}

export function usePoseFrame(
  videoRef: RefObject<HTMLVideoElement | null>,
  enabled: boolean,
): PoseTrackingState {
  const [status, setStatus] = useState<PoseTrackingStatus>('loading')
  const [frame, setFrame] = useState<PoseFrame | null>(null)
  const frameRef = useRef<PoseFrame | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Lives outside the effect so seq keeps counting across a hologram
  // pause/resume (each toggle tears this effect down and restarts it),
  // matching docs/protocol.md: seq never goes backwards within one call.
  const seqRef = useRef(0)

  useEffect(() => {
    if (!enabled) return

    let animationFrameId = 0
    let lastLogTime = 0
    let readyCount = 0
    let latestFace: FaceReading | null = null
    const detectors: Detector[] = []

    function stopTracking() {
      cancelAnimationFrame(animationFrameId)
      for (const detector of detectors) detector.stop()
    }

    function handleError(message: string) {
      // One detector alone can't produce a PoseFrame, so stop both.
      stopTracking()
      setError(message)
      setStatus('error')
    }

    function offerFrames() {
      const video = videoRef.current
      if (video && video.readyState >= 2) {
        for (const detector of detectors) detector.offerFrame(video)
      }
      animationFrameId = requestAnimationFrame(offerFrames)
    }

    function handleReady() {
      readyCount += 1
      if (readyCount < 2) return
      setStatus('tracking')
      setError(null) // clear a previous attempt's error, if this is a retry
      offerFrames()
    }

    detectors.push(
      startDetector('face', {
        onReady: handleReady,
        onDetection: (faceReading) => {
          latestFace = faceReading
        },
        onError: handleError,
      }),
      // Each pose result produces one PoseFrame, paired with the newest face
      // result. The detectors run at their own pace, so the two can come
      // from camera frames up to one face detection apart; waiting to match
      // them exactly would hold both back to the slower one.
      startDetector('pose', {
        onReady: handleReady,
        onDetection: (joints, t) => {
          if (!latestFace) return
          const poseFrame = buildPoseFrame(seqRef.current, t, joints, latestFace)
          seqRef.current += 1
          frameRef.current = poseFrame
          setFrame(poseFrame)

          const now = performance.now()
          if (debugTrackingLogEnabled() && now - lastLogTime > LOG_INTERVAL_MS) {
            lastLogTime = now
            console.log('[tracking] pose frame', poseFrame)
          }
        },
        onError: handleError,
      }),
    )

    return () => {
      stopTracking()
      // The last pose belongs to this run. Kept, it would be sent again as
      // if it were new when the hologram is turned back on, and would hide
      // that tracking is still restarting.
      frameRef.current = null
      setFrame(null)
      setStatus('loading')
    }
  }, [enabled, videoRef])

  return { status, frame, frameRef, error }
}
