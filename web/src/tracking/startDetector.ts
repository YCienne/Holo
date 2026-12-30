import type { DetectionByKind, DetectorCommand, DetectorDelegate, DetectorEvent, DetectorKind } from './detectorMessages'

// Neither the WASM runtime fetch nor the model fetch has a deadline of its
// own. On a slow network or a misconfigured static host either can stall
// forever, so a stall is turned into an error the user can see. The limit
// is long because a first visit downloads about 13 MB (later ones use the
// browser's cache), which took 24 s on a home connection and can take far
// longer on mobile data. A download that fails outright reports at once.
export const DETECTOR_LOAD_TIMEOUT_MS = 120000

export interface DetectorCallbacks<K extends DetectorKind> {
  onReady: () => void
  onDetection: (detection: DetectionByKind[K], t: number) => void
  // Called at most once; the detector has already stopped itself.
  onError: (message: string) => void
}

export interface Detector {
  // Sends the video's current frame for detection, unless the detector is
  // still working on an earlier one or has already seen this one. Skipping
  // instead of queueing keeps the delay at one detection, however slow the
  // machine is.
  offerFrame: (video: HTMLVideoElement) => void
  stop: () => void
}

// Runs one MediaPipe detector in its own worker, so a detection (tens of
// milliseconds) never blocks rendering or the UI on the main thread.
export function startDetector<K extends DetectorKind>(kind: K, callbacks: DetectorCallbacks<K>): Detector {
  let worker: Worker | null = null
  let loadTimer: ReturnType<typeof setTimeout> | undefined
  let ready = false
  let busy = false
  let stopped = false
  // Starts at 0 so that a camera still at time 0 is skipped: Chrome says it has
  // a frame by then, but refuses to copy it until the video starts moving.
  let lastVideoTime = 0

  // terminate() also drops the model, its GPU context and any detection in
  // progress, so nothing keeps tracking after this returns.
  function stop() {
    stopped = true
    clearTimeout(loadTimer)
    worker?.terminate()
    worker = null
  }

  function fail(message: string) {
    if (stopped) return
    stop()
    callbacks.onError(message)
  }

  function send(target: Worker, command: DetectorCommand, transfer: Transferable[] = []) {
    target.postMessage(command, transfer)
  }

  function load(delegate: DetectorDelegate) {
    const current = new Worker(new URL('./detector.worker.ts', import.meta.url), { type: 'module' })
    worker = current
    clearTimeout(loadTimer)
    loadTimer = setTimeout(() => {
      fail(`Timed out loading the ${kind} model`)
    }, DETECTOR_LOAD_TIMEOUT_MS)

    current.onerror = (event) => {
      fail(event.message || `The ${kind} detector stopped unexpectedly`)
    }
    current.onmessage = (event: MessageEvent<DetectorEvent<K>>) => {
      // A message can already be queued when its worker is terminated.
      if (stopped || worker !== current) return
      const message = event.data
      switch (message.type) {
        case 'ready':
          clearTimeout(loadTimer)
          ready = true
          callbacks.onReady()
          break
        case 'load-failed':
          if (delegate === 'GPU') {
            // Not every browser/device can run the GPU delegate; CPU is
            // slower but far more widely supported. It needs a new worker:
            // MediaPipe's runtime can only be initialised once per worker.
            console.warn(`[tracking] GPU delegate unavailable for the ${kind} detector, retrying on CPU`, message.message)
            current.terminate()
            load('CPU')
          } else {
            fail(message.message)
          }
          break
        case 'detected':
          busy = false
          callbacks.onDetection(message.detection, message.t)
          break
        case 'detect-failed':
          // A detector that throws (rather than finding nobody, which is
          // normal) is broken, a lost GPU context say, and unlikely to
          // recover on the next frame.
          fail(message.message)
          break
      }
    }

    // Absolute, because a worker resolves relative URLs against its own
    // script. Built from BASE_URL so it still works under a path prefix.
    const assetBaseUrl = new URL(import.meta.env.BASE_URL, document.baseURI).href
    send(current, { type: 'load', kind, delegate, assetBaseUrl })
  }

  function offerFrame(video: HTMLVideoElement) {
    if (stopped || !ready || busy || video.currentTime === lastVideoTime) return
    busy = true
    lastVideoTime = video.currentTime
    const t = performance.now()
    // The camera frame is moved to the worker, not copied, and never leaves
    // the browser.
    createImageBitmap(video).then(
      (image) => {
        if (stopped || !worker) image.close()
        else send(worker, { type: 'detect', image, t }, [image])
      },
      (error: unknown) => {
        fail(error instanceof Error ? error.message : 'Could not read the camera frame')
      },
    )
  }

  load('GPU')
  return { offerFrame, stop }
}
