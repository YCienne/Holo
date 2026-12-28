import { describe, expect, it, vi } from 'vitest'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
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
}))

describe('loadVrm', () => {
  it('returns the parsed VRM from userData', async () => {
    const fakeVrm = { scene: {} }
    const loaderInstance = { register: vi.fn(), loadAsync: vi.fn().mockResolvedValue({ userData: { vrm: fakeVrm } }) }
    vi.mocked(GLTFLoader).mockImplementation(function () {
      return loaderInstance as unknown as GLTFLoader
    })

    const vrm = await loadVrm('/avatars/test.vrm')

    expect(vrm).toBe(fakeVrm)
    expect(loaderInstance.loadAsync).toHaveBeenCalledWith('/avatars/test.vrm')
  })

  it('throws when the file has no VRM data', async () => {
    const loaderInstance = { register: vi.fn(), loadAsync: vi.fn().mockResolvedValue({ userData: {} }) }
    vi.mocked(GLTFLoader).mockImplementation(function () {
      return loaderInstance as unknown as GLTFLoader
    })

    await expect(loadVrm('/avatars/test.vrm')).rejects.toThrow('No VRM data found')
  })

  it('times out instead of hanging forever when the fetch stalls', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const loaderInstance = { register: vi.fn(), loadAsync: vi.fn().mockReturnValue(new Promise(() => {})) }
    vi.mocked(GLTFLoader).mockImplementation(function () {
      return loaderInstance as unknown as GLTFLoader
    })

    const resultPromise = loadVrm('/avatars/test.vrm')
    const assertion = expect(resultPromise).rejects.toThrow('Timed out loading')
    await vi.runAllTimersAsync()
    await assertion

    vi.useRealTimers()
  })
})
