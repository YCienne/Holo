import { describe, expect, it, vi } from 'vitest'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMUtils } from '@pixiv/three-vrm'
import { loadVrm } from './loadVrm'

vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => {
  return {
    GLTFLoader: vi.fn().mockImplementation(() => ({
      register: vi.fn(),
      loadAsync: vi.fn(),
    })),
  }
})

vi.mock('@pixiv/three-vrm', () => ({
  VRMLoaderPlugin: vi.fn(),
  VRMUtils: { deepDispose: vi.fn() },
}))

describe('loadVrm', () => {
  it('returns the parsed VRM from userData', async () => {
    const fakeVrm = { scene: {} }
    const loaderInstance = { register: vi.fn(), loadAsync: vi.fn().mockResolvedValue({ userData: { vrm: fakeVrm } }) }
    vi.mocked(GLTFLoader).mockImplementation(function () {
      return loaderInstance as unknown as GLTFLoader
    })

    const vrm = await loadVrm('/avatars/test.vrm').promise

    expect(vrm).toBe(fakeVrm)
    expect(loaderInstance.loadAsync).toHaveBeenCalledWith('/avatars/test.vrm')
  })

  it('throws when the file has no VRM data', async () => {
    const loaderInstance = { register: vi.fn(), loadAsync: vi.fn().mockResolvedValue({ userData: {} }) }
    vi.mocked(GLTFLoader).mockImplementation(function () {
      return loaderInstance as unknown as GLTFLoader
    })

    await expect(loadVrm('/avatars/test.vrm').promise).rejects.toThrow('No VRM data found')
  })

  it('times out instead of hanging forever when the fetch stalls', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const loaderInstance = { register: vi.fn(), loadAsync: vi.fn().mockReturnValue(new Promise(() => {})) }
    vi.mocked(GLTFLoader).mockImplementation(function () {
      return loaderInstance as unknown as GLTFLoader
    })

    const resultPromise = loadVrm('/avatars/test.vrm').promise
    const assertion = expect(resultPromise).rejects.toThrow('Timed out loading')
    await vi.runAllTimersAsync()
    await assertion

    vi.useRealTimers()
  })

  it('disposes a scene that finishes loading after its own timeout already fired', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const fakeScene = {}
    let resolveLoad!: (gltf: { userData: { vrm: { scene: unknown } } }) => void
    const loaderInstance = {
      register: vi.fn(),
      loadAsync: vi.fn().mockReturnValue(
        new Promise((resolve) => {
          resolveLoad = resolve
        }),
      ),
    }
    vi.mocked(GLTFLoader).mockImplementation(function () {
      return loaderInstance as unknown as GLTFLoader
    })

    const { promise } = loadVrm('/avatars/test.vrm')
    const assertion = expect(promise).rejects.toThrow('Timed out loading')
    await vi.runAllTimersAsync()
    await assertion

    resolveLoad({ userData: { vrm: { scene: fakeScene } } })
    await Promise.resolve()
    await Promise.resolve()

    expect(vi.mocked(VRMUtils.deepDispose)).toHaveBeenCalledWith(fakeScene)
    vi.useRealTimers()
  })

  it('cancel() clears the pending timer so it does not fire after the caller is done with it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const loaderInstance = { register: vi.fn(), loadAsync: vi.fn().mockReturnValue(new Promise(() => {})) }
    vi.mocked(GLTFLoader).mockImplementation(function () {
      return loaderInstance as unknown as GLTFLoader
    })

    const { promise, cancel } = loadVrm('/avatars/test.vrm')
    const rejectionCheck = vi.fn()
    promise.catch(rejectionCheck)
    cancel()

    await vi.runAllTimersAsync()

    expect(rejectionCheck).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
})
