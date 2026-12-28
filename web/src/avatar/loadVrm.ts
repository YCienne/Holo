import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMLoaderPlugin } from '@pixiv/three-vrm'
import type { VRM } from '@pixiv/three-vrm'

// The asset fetch has no deadline of its own. On a slow network or a
// misconfigured static host, it can stall forever, leaving status stuck
// on 'loading' with no error and no retry. Race it against a timer so a
// stall surfaces as a recoverable error instead.
const VRM_LOAD_TIMEOUT_MS = 15000

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(message))
    }, ms)
  })
  try {
    return await Promise.race([promise, timeout])
  } finally {
    clearTimeout(timeoutId)
  }
}

export async function loadVrm(url: string): Promise<VRM> {
  const loader = new GLTFLoader()
  loader.register((parser) => new VRMLoaderPlugin(parser))

  const gltf = await withTimeout(loader.loadAsync(url), VRM_LOAD_TIMEOUT_MS, `Timed out loading ${url}`)
  const vrm = gltf.userData.vrm as VRM | undefined
  if (!vrm) {
    throw new Error(`No VRM data found in ${url}`)
  }
  return vrm
}
