import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useCamera } from './useCamera'

function stubGetUserMedia(getUserMedia: typeof navigator.mediaDevices.getUserMedia) {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  })
}

afterEach(() => {
  // @ts-expect-error -- jsdom has no mediaDevices of its own to restore.
  delete navigator.mediaDevices
})

describe('useCamera', () => {
  it('requests the camera and exposes the resulting stream', async () => {
    const stopTrack = vi.fn()
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream)
    stubGetUserMedia(getUserMedia)

    const { result, unmount } = renderHook(() => useCamera())

    expect(result.current.status).toBe('requesting')
    await waitFor(() => {
      expect(result.current.status).toBe('ready')
    })

    expect(result.current.stream).toBe(fakeStream)
    expect(getUserMedia).toHaveBeenCalledWith({ video: true })

    unmount()
    expect(stopTrack).toHaveBeenCalledTimes(1)
  })

  it('surfaces an error when the camera cannot be accessed', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(new Error('Permission denied'))
    stubGetUserMedia(getUserMedia)

    const { result } = renderHook(() => useCamera())

    await waitFor(() => {
      expect(result.current.status).toBe('error')
    })
    expect(result.current.error).toBe('Permission denied')
    expect(result.current.stream).toBeNull()
  })

  it('stops tracks opened after unmount instead of leaving the camera on', async () => {
    const stopTrack = vi.fn()
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream
    let resolveGetUserMedia: (stream: MediaStream) => void = () => {
      throw new Error('resolveGetUserMedia was not assigned')
    }
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((resolve) => {
          resolveGetUserMedia = resolve
        }),
    )
    stubGetUserMedia(getUserMedia)

    const { unmount } = renderHook(() => useCamera())
    unmount()
    resolveGetUserMedia(fakeStream)

    await waitFor(() => {
      expect(stopTrack).toHaveBeenCalledTimes(1)
    })
  })
})
