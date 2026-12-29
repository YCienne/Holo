import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { VRMUtils } from '@pixiv/three-vrm'
import { useVrm } from './useVrm'
import { loadVrm } from './loadVrm'

vi.mock('./loadVrm', () => ({
  loadVrm: vi.fn(),
}))

vi.mock('@pixiv/three-vrm', () => ({
  VRMUtils: { deepDispose: vi.fn() },
}))

afterEach(() => {
  vi.clearAllMocks()
})

describe('useVrm', () => {
  it('loads the VRM and reports ready', async () => {
    const fakeVrm = { scene: {} }
    vi.mocked(loadVrm).mockReturnValue({ promise: Promise.resolve(fakeVrm as never), cancel: vi.fn() })

    const { result } = renderHook(() => useVrm('/avatars/test.vrm'))

    expect(result.current.status).toBe('loading')
    await waitFor(() => {
      expect(result.current.status).toBe('ready')
    })
    expect(result.current.vrm).toBe(fakeVrm)
  })

  it('surfaces an error when loading fails', async () => {
    vi.mocked(loadVrm).mockReturnValue({
      promise: Promise.reject(new Error('No VRM data found')),
      cancel: vi.fn(),
    })

    const { result } = renderHook(() => useVrm('/avatars/test.vrm'))

    await waitFor(() => {
      expect(result.current.status).toBe('error')
    })
    expect(result.current.error).toBe('No VRM data found')
  })

  it('disposes the VRM scene on unmount', async () => {
    const fakeVrm = { scene: {} }
    vi.mocked(loadVrm).mockReturnValue({ promise: Promise.resolve(fakeVrm as never), cancel: vi.fn() })

    const { result, unmount } = renderHook(() => useVrm('/avatars/test.vrm'))
    await waitFor(() => {
      expect(result.current.status).toBe('ready')
    })

    unmount()

    expect(vi.mocked(VRMUtils.deepDispose)).toHaveBeenCalledWith(fakeVrm.scene)
  })

  it('cancels the pending load on unmount so its timer does not outlive the component', () => {
    const cancel = vi.fn()
    vi.mocked(loadVrm).mockReturnValue({ promise: new Promise(() => {}), cancel })

    const { unmount } = renderHook(() => useVrm('/avatars/test.vrm'))
    unmount()

    expect(cancel).toHaveBeenCalledTimes(1)
  })
})
