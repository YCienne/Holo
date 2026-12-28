import { vi } from 'vitest'
import type { DetectorCommand, DetectorDelegate, DetectorEvent, DetectorKind } from '../detectorMessages'

// A minimal stand-in for a detector worker: jsdom has no Worker, and
// MediaPipe can't run in it anyway. Reports ready by itself unless
// autoReady is off; detections are sent by the test through emit().
export class FakeDetectorWorker {
  static instances: FakeDetectorWorker[] = []
  static autoReady = true

  onmessage: ((event: { data: DetectorEvent }) => void) | null = null
  onerror: ((event: { message: string }) => void) | null = null
  kind: DetectorKind | null = null
  delegate: DetectorDelegate | null = null
  assetBaseUrl: string | null = null
  detectCommands: Extract<DetectorCommand, { type: 'detect' }>[] = []
  terminate = vi.fn()

  constructor() {
    FakeDetectorWorker.instances.push(this)
  }

  postMessage(command: DetectorCommand): void {
    if (command.type === 'detect') {
      this.detectCommands.push(command)
      return
    }
    this.kind = command.kind
    this.delegate = command.delegate
    this.assetBaseUrl = command.assetBaseUrl
    if (FakeDetectorWorker.autoReady) {
      queueMicrotask(() => {
        this.emit({ type: 'ready' })
      })
    }
  }

  emit(event: DetectorEvent): void {
    this.onmessage?.({ data: event })
  }
}

export function latestDetectorWorker(kind: DetectorKind): FakeDetectorWorker {
  const worker = FakeDetectorWorker.instances.filter((w) => w.kind === kind).at(-1)
  if (!worker) throw new Error(`no ${kind} detector worker was created`)
  return worker
}

// Undone by vi.unstubAllGlobals().
export function stubDetectorWorkers({ autoReady = true } = {}) {
  FakeDetectorWorker.instances = []
  FakeDetectorWorker.autoReady = autoReady
  const closeImage = vi.fn()
  const createImageBitmap = vi.fn(() => Promise.resolve({ close: closeImage } as unknown as ImageBitmap))
  vi.stubGlobal('Worker', FakeDetectorWorker)
  vi.stubGlobal('createImageBitmap', createImageBitmap)
  return { closeImage, createImageBitmap }
}
