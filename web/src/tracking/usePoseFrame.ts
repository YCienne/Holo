import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { FaceLandmarker, FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { PoseFrame } from '../shared'
import { buildPoseFrame } from './poseFrame'

export type PoseTrackingStatus = 'loading' | 'tracking' | 'error'

export interface PoseTrackingState {
  status: PoseTrackingStatus
  frame: PoseFrame | null
  error: string | null
}

// The WASM runtime and both model files are self-hosted (see web/public/wasm
// and web/public/models) rather than fetched from Google's CDN at startup.
const WASM_BASE_PATH = '/wasm'
const POSE_MODEL_ASSET_PATH = '/models/pose_landmarker_lite.task'
const FACE_MODEL_ASSET_PATH = '/models/face_landmarker.task'

// Detection runs on every video frame, but logging every frame would flood
// the console. This just throttles what we print, not the tracking itself.
const LOG_INTERVAL_MS = 500

export function usePoseFrame(
  videoRef: RefObject<HTMLVideoElement | null>,
  enabled: boolean,
): PoseTrackingState {
  const [status, setStatus] = useState<PoseTrackingStatus>('loading')
  const [frame, setFrame] = useState<PoseFrame | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Lives outside the effect so seq keeps counting across a hologram
  // pause/resume (each toggle tears this effect down and restarts it),
  // matching docs/protocol.md: seq never goes backwards within one call.
  const seqRef = useRef(0)

  useEffect(() => {
    if (!enabled) return

    let cancelled = false
    let animationFrameId = 0
    let lastVideoTime = -1
    let lastLogTime = 0
    let poseLandmarker: PoseLandmarker | null = null
    let faceLandmarker: FaceLandmarker | null = null

    function detectFrame() {
      const video = videoRef.current
      if (
        video &&
        poseLandmarker &&
        faceLandmarker &&
        video.readyState >= 2 &&
        video.currentTime !== lastVideoTime
      ) {
        lastVideoTime = video.currentTime
        const now = performance.now()
        try {
          // Both detectors run against the same video frame in this tick, so
          // the body pose and head/face data they return line up in time.
          const poseResult = poseLandmarker.detectForVideo(video, now)
          const faceResult = faceLandmarker.detectForVideo(video, now)
          const poseFrame = buildPoseFrame(seqRef.current, now, poseResult, faceResult)
          seqRef.current += 1
          setFrame(poseFrame)

          if (now - lastLogTime > LOG_INTERVAL_MS) {
            lastLogTime = now
            console.log('[tracking] pose frame', poseFrame)
          }
        } catch (detectionError: unknown) {
          // A detector throwing (as opposed to returning no detection,
          // which is normal and handled in buildPoseFrame) means something
          // is genuinely broken -- the GPU context, say -- and is unlikely
          // to recover on the next frame. Surface it and stop, the same
          // way a startup failure does below, rather than silently retrying
          // forever or masking a stalled avatar with no explanation. Close
          // both landmarkers here too: the loop stopping means effect
          // cleanup (which would otherwise close them) won't run until
          // tracking is disabled or the component unmounts.
          if (!cancelled) {
            setError(detectionError instanceof Error ? detectionError.message : 'Tracking failed')
            setStatus('error')
          }
          poseLandmarker.close()
          faceLandmarker.close()
          poseLandmarker = null
          faceLandmarker = null
          return
        }
      }
      animationFrameId = requestAnimationFrame(detectFrame)
    }

    async function start() {
      const vision = await FilesetResolver.forVisionTasks(WASM_BASE_PATH)
      const [poseOutcome, faceOutcome] = await Promise.allSettled([
        PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: POSE_MODEL_ASSET_PATH, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
        }),
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: FACE_MODEL_ASSET_PATH, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        }),
      ])

      // allSettled (not all) so that if one rejects, the other -- if it
      // succeeded -- still gets closed instead of leaking its GPU/WASM
      // resources. That would otherwise repeat on every retry (e.g.
      // toggling the hologram while startup is flaky).
      if (poseOutcome.status === 'fulfilled' && faceOutcome.status === 'rejected') {
        poseOutcome.value.close()
      }
      if (faceOutcome.status === 'fulfilled' && poseOutcome.status === 'rejected') {
        faceOutcome.value.close()
      }
      if (poseOutcome.status === 'rejected') throw poseOutcome.reason
      if (faceOutcome.status === 'rejected') throw faceOutcome.reason

      if (cancelled) {
        poseOutcome.value.close()
        faceOutcome.value.close()
        return
      }
      poseLandmarker = poseOutcome.value
      faceLandmarker = faceOutcome.value
      setStatus('tracking')
      setError(null) // clear a previous attempt's error, if this is a retry
      detectFrame()
    }

    start().catch((trackingError: unknown) => {
      if (cancelled) return
      setError(trackingError instanceof Error ? trackingError.message : 'Could not start tracking')
      setStatus('error')
    })

    return () => {
      cancelled = true
      cancelAnimationFrame(animationFrameId)
      poseLandmarker?.close()
      faceLandmarker?.close()
    }
  }, [enabled, videoRef])

  return { status, frame, error }
}
