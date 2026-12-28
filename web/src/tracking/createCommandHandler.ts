import { FaceLandmarker, FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import { readFace, readJoints } from './poseFrame'
import type {
  DetectionByKind,
  DetectorCommand,
  DetectorDelegate,
  DetectorEvent,
  DetectorKind,
} from './detectorMessages'

type Detect = (image: ImageBitmap, t: number) => DetectionByKind[DetectorKind]

// The WASM runtime and both model files are self-hosted (see web/public/wasm
// and web/public/models) rather than fetched from Google's CDN at startup.
async function loadDetector(
  kind: DetectorKind,
  delegate: DetectorDelegate,
  assetBaseUrl: string,
): Promise<Detect> {
  // `true` picks the ES module build of the runtime. The default build
  // loads through importScripts, which module workers don't have.
  const vision = await FilesetResolver.forVisionTasks(`${assetBaseUrl}wasm`, true)

  if (kind === 'pose') {
    const landmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: `${assetBaseUrl}models/pose_landmarker_lite.task`, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    })
    return (image, t) => readJoints(landmarker.detectForVideo(image, t))
  }

  const landmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: `${assetBaseUrl}models/face_landmarker.task`, delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  })
  return (image, t) => readFace(landmarker.detectForVideo(image, t))
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

// Everything a detector worker does, kept apart from detector.worker.ts so
// it can be tested without a real Worker.
export function createCommandHandler(
  post: (event: DetectorEvent) => void,
): (command: DetectorCommand) => Promise<void> {
  let detect: Detect | null = null

  return async (command) => {
    if (command.type === 'load') {
      try {
        detect = await loadDetector(command.kind, command.delegate, command.assetBaseUrl)
        post({ type: 'ready' })
      } catch (error: unknown) {
        post({ type: 'load-failed', message: messageOf(error, `Could not load the ${command.kind} model`) })
      }
      return
    }

    try {
      if (!detect) throw new Error('Detector used before it finished loading')
      post({ type: 'detected', t: command.t, detection: detect(command.image, command.t) })
    } catch (error: unknown) {
      post({ type: 'detect-failed', message: messageOf(error, 'Tracking failed') })
    } finally {
      // Frees the camera frame now instead of whenever it is garbage
      // collected, which can lag far behind at this rate.
      command.image.close()
    }
  }
}
