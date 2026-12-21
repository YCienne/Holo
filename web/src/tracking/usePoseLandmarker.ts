import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { NormalizedLandmark } from '@mediapipe/tasks-vision'

export type PoseTrackingStatus = 'loading' | 'tracking' | 'error'

export interface PoseTrackingState {
  status: PoseTrackingStatus
  landmarks: NormalizedLandmark[] | null
  error: string | null
}

// Both the WASM runtime and the model file are self-hosted (see web/public/wasm
// and web/public/models) rather than fetched from Google's CDN at startup.
const WASM_BASE_PATH = '/wasm'
const MODEL_ASSET_PATH = '/models/pose_landmarker_lite.task'

// Detection runs on every video frame, but logging every frame would flood
// the console. This just throttles what we print, not the tracking itself.
const LOG_INTERVAL_MS = 500

export function usePoseLandmarker(
  videoRef: RefObject<HTMLVideoElement | null>,
  enabled: boolean,
): PoseTrackingState {
  const [status, setStatus] = useState<PoseTrackingStatus>('loading')
  const [landmarks, setLandmarks] = useState<NormalizedLandmark[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!enabled) return

    let cancelled = false
    let animationFrameId = 0
    let lastVideoTime = -1
    let lastLogTime = 0
    let landmarker: PoseLandmarker | null = null

    function detectFrame() {
      const video = videoRef.current
      if (video && landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime
        const result = landmarker.detectForVideo(video, performance.now())
        const pose = result.landmarks[0] ?? null
        setLandmarks(pose)

        const now = performance.now()
        if (now - lastLogTime > LOG_INTERVAL_MS) {
          lastLogTime = now
          console.log('[tracking] pose landmarks', pose)
        }
      }
      animationFrameId = requestAnimationFrame(detectFrame)
    }

    async function start() {
      const vision = await FilesetResolver.forVisionTasks(WASM_BASE_PATH)
      const created = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MODEL_ASSET_PATH,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numPoses: 1,
      })

      if (cancelled) {
        created.close()
        return
      }
      landmarker = created
      setStatus('tracking')
      detectFrame()
    }

    start().catch((trackingError: unknown) => {
      if (cancelled) return
      setError(
        trackingError instanceof Error ? trackingError.message : 'Could not start pose tracking',
      )
      setStatus('error')
    })

    return () => {
      cancelled = true
      cancelAnimationFrame(animationFrameId)
      landmarker?.close()
    }
  }, [enabled, videoRef])

  return { status, landmarks, error }
}
