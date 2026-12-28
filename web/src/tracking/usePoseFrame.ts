import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { FaceLandmarker, FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { WasmFileset } from '@mediapipe/tasks-vision'
import type { PoseFrame } from '../shared'
import { buildPoseFrame } from './poseFrame'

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

// The WASM runtime and both model files are self-hosted (see web/public/wasm
// and web/public/models) rather than fetched from Google's CDN at startup.
// Built from BASE_URL (which Vite always ends with a slash), not a
// hardcoded leading slash, so these still resolve if the app is ever
// served under a path prefix instead of the domain root.
const WASM_BASE_PATH = `${import.meta.env.BASE_URL}wasm`
const POSE_MODEL_ASSET_PATH = `${import.meta.env.BASE_URL}models/pose_landmarker_lite.task`
const FACE_MODEL_ASSET_PATH = `${import.meta.env.BASE_URL}models/face_landmarker.task`

// Detection runs on every video frame, but logging every frame would flood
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

// Neither the WASM runtime fetch nor a landmarker's model fetch has a
// deadline of its own. On a slow network or a misconfigured static host,
// either can stall forever, leaving status stuck on 'loading' with no
// error and no retry. Race each against a timer so a stall surfaces as a
// recoverable error instead.
const WASM_LOAD_TIMEOUT_MS = 15000
const LANDMARKER_LOAD_TIMEOUT_MS = 15000

interface TimedLoad<T> {
  promise: Promise<T>
  // Clears the pending timer immediately (e.g. on unmount or a retry),
  // instead of leaving it running for up to the full timeout after
  // nothing is listening to it anymore.
  cancel: () => void
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string, onLateSettle?: (value: T) => void): TimedLoad<T> {
  let timedOut = false
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(() => {
      timedOut = true
      reject(new Error(message))
    }, ms)
  })

  // If the load does eventually finish after timing out, hand its result
  // to the caller to dispose -- the race below has already rejected by
  // then, so nothing else will ever see this result.
  promise.then((value) => {
    if (timedOut) onLateSettle?.(value)
  }, () => {})

  const guarded = Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timeoutId)
  })

  return {
    promise: guarded,
    cancel: () => {
      clearTimeout(timeoutId)
    },
  }
}

// Not every browser/device can initialize the GPU delegate. Retrying on
// CPU -- slower, but far more broadly supported -- means a GPU failure
// doesn't stop tracking from starting at all. isCancelled is checked
// before starting the CPU retry so a disabled/unmounted effect doesn't
// go on to load a model nobody wants anymore (and potentially contend
// with a newer tracking attempt's own model load).
async function createPoseLandmarker(vision: WasmFileset, isCancelled: () => boolean): Promise<PoseLandmarker> {
  try {
    return await PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: POSE_MODEL_ASSET_PATH, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
    })
  } catch (gpuError) {
    if (isCancelled()) throw gpuError
    console.warn('[tracking] GPU delegate unavailable for the pose landmarker, retrying on CPU', gpuError)
    return PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: POSE_MODEL_ASSET_PATH, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
    })
  }
}

async function createFaceLandmarker(vision: WasmFileset, isCancelled: () => boolean): Promise<FaceLandmarker> {
  try {
    return await FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: FACE_MODEL_ASSET_PATH, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    })
  } catch (gpuError) {
    if (isCancelled()) throw gpuError
    console.warn('[tracking] GPU delegate unavailable for the face landmarker, retrying on CPU', gpuError)
    return FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: FACE_MODEL_ASSET_PATH, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    })
  }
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

    let cancelled = false
    let animationFrameId = 0
    let lastVideoTime = -1
    let lastLogTime = 0
    let poseLandmarker: PoseLandmarker | null = null
    let faceLandmarker: FaceLandmarker | null = null
    let cancelWasmLoad: (() => void) | null = null
    let cancelPoseLoad: (() => void) | null = null
    let cancelFaceLoad: (() => void) | null = null

    // Several independent checks below may all decide to close the same
    // landmarker (effect cancelled, sibling failed, its own load timed out
    // but it arrived late anyway, ...); close idempotently so whichever
    // notices first wins and the rest are no-ops.
    const closedLandmarkers = new WeakSet<{ close(): void }>()
    function closeOnce(landmarker: { close(): void }) {
      if (!closedLandmarkers.has(landmarker)) {
        closedLandmarkers.add(landmarker)
        landmarker.close()
      }
    }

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
          frameRef.current = poseFrame
          setFrame(poseFrame)

          if (debugTrackingLogEnabled() && now - lastLogTime > LOG_INTERVAL_MS) {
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
      const wasmLoad = withTimeout(
        FilesetResolver.forVisionTasks(WASM_BASE_PATH),
        WASM_LOAD_TIMEOUT_MS,
        'Timed out loading the tracking runtime',
      )
      cancelWasmLoad = wasmLoad.cancel
      const vision = await wasmLoad.promise

      const poseLoad = withTimeout(
        createPoseLandmarker(vision, () => cancelled),
        LANDMARKER_LOAD_TIMEOUT_MS,
        'Timed out loading the pose model',
        closeOnce,
      )
      const faceLoad = withTimeout(
        createFaceLandmarker(vision, () => cancelled),
        LANDMARKER_LOAD_TIMEOUT_MS,
        'Timed out loading the face model',
        closeOnce,
      )
      cancelPoseLoad = poseLoad.cancel
      cancelFaceLoad = faceLoad.cancel
      const posePromise = poseLoad.promise
      const facePromise = faceLoad.promise

      // If the effect is disabled/unmounted while a landmarker is still
      // being created, close it as soon as it does fulfill -- independent
      // of whether its sibling ever settles. Otherwise, if the sibling's
      // CPU retry hangs or is simply slow, this one would stay open with
      // nothing left to use it until the sibling finally settles (see the
      // allSettled check below), or indefinitely if it never does.
      posePromise.then((pose) => { if (cancelled) closeOnce(pose) }).catch(() => {})
      facePromise.then((face) => { if (cancelled) closeOnce(face) }).catch(() => {})

      // Promise.all rejects as soon as either creation rejects, without
      // waiting for the slower one to settle -- unlike allSettled, which
      // would leave status stuck on 'loading' until both settle (possibly
      // forever, if the slower one never does), and would report whichever
      // of the two we happened to check first rather than whichever
      // actually failed first. Once both have genuinely settled -- checked
      // separately, in the background, so it doesn't delay the fail-fast
      // path below -- close whichever one succeeded if the other failed,
      // instead of leaking it.
      void Promise.allSettled([posePromise, facePromise]).then(([poseOutcome, faceOutcome]) => {
        if (poseOutcome.status === 'rejected' && faceOutcome.status === 'fulfilled') {
          closeOnce(faceOutcome.value)
        }
        if (faceOutcome.status === 'rejected' && poseOutcome.status === 'fulfilled') {
          closeOnce(poseOutcome.value)
        }
      })

      const [createdPose, createdFace] = await Promise.all([posePromise, facePromise])

      if (cancelled) {
        closeOnce(createdPose)
        closeOnce(createdFace)
        return
      }
      poseLandmarker = createdPose
      faceLandmarker = createdFace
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
      cancelWasmLoad?.()
      cancelPoseLoad?.()
      cancelFaceLoad?.()
      poseLandmarker?.close()
      faceLandmarker?.close()
    }
  }, [enabled, videoRef])

  return { status, frame, frameRef, error }
}
