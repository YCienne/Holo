import type { FaceReading, JointReadings } from './poseFrame'

// Messages between usePoseFrame's thread and a detector worker. These stay
// inside the browser; what goes over the network is in docs/protocol.md.

export type DetectorKind = 'pose' | 'face'
export type DetectorDelegate = 'GPU' | 'CPU'

export interface DetectionByKind {
  pose: JointReadings
  face: FaceReading
}

export type DetectorCommand =
  | { type: 'load'; kind: DetectorKind; delegate: DetectorDelegate; assetBaseUrl: string }
  | { type: 'detect'; image: ImageBitmap; t: number }

export type DetectorEvent<K extends DetectorKind = DetectorKind> =
  | { type: 'ready' }
  | { type: 'load-failed'; message: string }
  | { type: 'detected'; t: number; detection: DetectionByKind[K] }
  | { type: 'detect-failed'; message: string }
