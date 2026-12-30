import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DETECTOR_LOAD_TIMEOUT_MS, startDetector } from './startDetector'
import { FakeDetectorWorker, latestDetectorWorker, stubDetectorWorkers } from './testSupport/fakeDetectorWorker'

function fakeVideo(currentTime: number) {
  return { currentTime } as unknown as HTMLVideoElement
}

async function flushMicrotasks() {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

describe('startDetector', () => {
  let onReady: ReturnType<typeof vi.fn<() => void>>
  let onDetection: ReturnType<typeof vi.fn<() => void>>
  let onError: ReturnType<typeof vi.fn<(message: string) => void>>
  let closeImage: ReturnType<typeof vi.fn>
  let createImageBitmap: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    ;({ closeImage, createImageBitmap } = stubDetectorWorkers({ autoReady: false }))
    onReady = vi.fn<() => void>()
    onDetection = vi.fn<() => void>()
    onError = vi.fn<(message: string) => void>()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  function start() {
    return startDetector('pose', { onReady, onDetection, onError })
  }

  it('asks a worker to load on the GPU with an absolute asset URL', () => {
    start()
    const worker = latestDetectorWorker('pose')
    expect(worker.delegate).toBe('GPU')
    expect(worker.assetBaseUrl).toMatch(/^http.*\/$/)
  })

  it('ignores frames until the detector is ready', () => {
    const detector = start()
    detector.offerFrame(fakeVideo(1))
    expect(createImageBitmap).not.toHaveBeenCalled()

    latestDetectorWorker('pose').emit({ type: 'ready' })
    expect(onReady).toHaveBeenCalledTimes(1)
    detector.offerFrame(fakeVideo(1))
    expect(createImageBitmap).toHaveBeenCalledTimes(1)
  })

  it('skips frames while a detection is in progress, then takes the newest one', async () => {
    const detector = start()
    const worker = latestDetectorWorker('pose')
    worker.emit({ type: 'ready' })

    detector.offerFrame(fakeVideo(1))
    detector.offerFrame(fakeVideo(2))
    detector.offerFrame(fakeVideo(3))
    await flushMicrotasks()
    expect(worker.detectCommands).toHaveLength(1)

    worker.emit({ type: 'detected', t: 5, detection: {} })
    expect(onDetection).toHaveBeenCalledWith({}, 5)
    detector.offerFrame(fakeVideo(4))
    await flushMicrotasks()
    expect(worker.detectCommands).toHaveLength(2)
  })

  it('does not detect the same video frame twice', async () => {
    const detector = start()
    const worker = latestDetectorWorker('pose')
    worker.emit({ type: 'ready' })
    detector.offerFrame(fakeVideo(1))
    await flushMicrotasks()
    worker.emit({ type: 'detected', t: 5, detection: {} })

    detector.offerFrame(fakeVideo(1))
    expect(createImageBitmap).toHaveBeenCalledTimes(1)
  })

  it('waits for the video to start moving, as its very first frame cannot be copied yet', () => {
    const detector = start()
    latestDetectorWorker('pose').emit({ type: 'ready' })
    detector.offerFrame(fakeVideo(0))
    expect(createImageBitmap).not.toHaveBeenCalled()

    detector.offerFrame(fakeVideo(0.02))
    expect(createImageBitmap).toHaveBeenCalledTimes(1)
  })

  it('retries on the CPU in a fresh worker when the GPU delegate fails', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    start()
    const gpuWorker = latestDetectorWorker('pose')
    gpuWorker.emit({ type: 'load-failed', message: 'GPU not supported' })

    const cpuWorker = latestDetectorWorker('pose')
    expect(cpuWorker).not.toBe(gpuWorker)
    expect(gpuWorker.terminate).toHaveBeenCalledTimes(1)
    expect(cpuWorker.delegate).toBe('CPU')
    expect(onError).not.toHaveBeenCalled()

    cpuWorker.emit({ type: 'ready' })
    expect(onReady).toHaveBeenCalledTimes(1)
  })

  it('reports an error once the CPU retry fails too', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    start()
    latestDetectorWorker('pose').emit({ type: 'load-failed', message: 'GPU not supported' })
    const cpuWorker = latestDetectorWorker('pose')
    cpuWorker.emit({ type: 'load-failed', message: 'model missing' })

    expect(onError).toHaveBeenCalledExactlyOnceWith('model missing')
    expect(cpuWorker.terminate).toHaveBeenCalledTimes(1)
    expect(FakeDetectorWorker.instances).toHaveLength(2)
  })

  it('times out instead of hanging forever when loading stalls', () => {
    start()
    vi.advanceTimersByTime(DETECTOR_LOAD_TIMEOUT_MS)

    expect(onError).toHaveBeenCalledExactlyOnceWith('Timed out loading the pose model')
    expect(latestDetectorWorker('pose').terminate).toHaveBeenCalledTimes(1)
  })

  it('stops and reports when a detection fails or the worker crashes', () => {
    start()
    const failing = latestDetectorWorker('pose')
    failing.emit({ type: 'ready' })
    failing.emit({ type: 'detect-failed', message: 'GPU context lost' })
    expect(onError).toHaveBeenLastCalledWith('GPU context lost')
    expect(failing.terminate).toHaveBeenCalledTimes(1)

    start()
    const crashing = latestDetectorWorker('pose')
    crashing.onerror?.({ message: '' })
    expect(onError).toHaveBeenLastCalledWith('The pose detector stopped unexpectedly')
    expect(crashing.terminate).toHaveBeenCalledTimes(1)
  })

  it('terminates the worker, clears its timer and ignores late results once stopped', () => {
    const detector = start()
    const worker = latestDetectorWorker('pose')
    detector.stop()

    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
    worker.emit({ type: 'ready' })
    worker.emit({ type: 'detected', t: 1, detection: {} })
    worker.emit({ type: 'load-failed', message: 'late' })
    expect(onReady).not.toHaveBeenCalled()
    expect(onDetection).not.toHaveBeenCalled()
    expect(FakeDetectorWorker.instances).toHaveLength(1)
  })

  it('discards a camera frame that is captured after stopping', async () => {
    const detector = start()
    const worker = latestDetectorWorker('pose')
    worker.emit({ type: 'ready' })
    detector.offerFrame(fakeVideo(1))
    detector.stop()
    await flushMicrotasks()

    expect(worker.detectCommands).toHaveLength(0)
    expect(closeImage).toHaveBeenCalledTimes(1)
  })
})
