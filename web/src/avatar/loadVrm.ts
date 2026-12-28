import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm'
import type { VRM } from '@pixiv/three-vrm'

// The asset fetch has no deadline of its own. On a slow network or a
// misconfigured static host, it can stall forever, leaving status stuck
// on 'loading' with no error and no retry. Race it against a timer so a
// stall surfaces as a recoverable error instead.
const VRM_LOAD_TIMEOUT_MS = 15000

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

export function loadVrm(url: string): TimedLoad<VRM> {
  const loader = new GLTFLoader()
  loader.register((parser) => new VRMLoaderPlugin(parser))

  const { promise: fetchPromise, cancel } = withTimeout(
    loader.loadAsync(url),
    VRM_LOAD_TIMEOUT_MS,
    `Timed out loading ${url}`,
    (lateGltf) => {
      const lateVrm = lateGltf.userData.vrm as VRM | undefined
      if (lateVrm) VRMUtils.deepDispose(lateVrm.scene)
    },
  )

  const promise = fetchPromise.then((gltf) => {
    const vrm = gltf.userData.vrm as VRM | undefined
    if (!vrm) {
      throw new Error(`No VRM data found in ${url}`)
    }
    return vrm
  })

  return { promise, cancel }
}
