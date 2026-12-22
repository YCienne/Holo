import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { useMicrophone } from './useMicrophone'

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

describe('useMicrophone', () => {
  it('requests the microphone and exposes the resulting stream', async () => {
    const stopTrack = vi.fn()
    const fakeStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream)
    stubGetUserMedia(getUserMedia)

    const { result, unmount } = renderHook(() => useMicrophone())

    expect(result.current.status).toBe('requesting')
    await waitFor(() => {
      expect(result.current.status).toBe('ready')
    })

    expect(result.current.stream).toBe(fakeStream)
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true })

    unmount()
    expect(stopTrack).toHaveBeenCalledTimes(1)
  })

  it('surfaces an error when the microphone cannot be accessed', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(new Error('Permission denied'))
    stubGetUserMedia(getUserMedia)

    const { result } = renderHook(() => useMicrophone())

    await waitFor(() => {
      expect(result.current.status).toBe('error')
    })
    expect(result.current.error).toBe('Permission denied')
    expect(result.current.stream).toBeNull()
  })
})
