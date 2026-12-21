import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { NormalizedLandmark, PoseLandmarkerResult } from '@mediapipe/tasks-vision'
import { usePoseLandmarker } from './usePoseLandmarker'

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  PoseLandmarker: { createFromOptions: vi.fn() },
}))

function fakeVideo(overrides: Partial<HTMLVideoElement> = {}) {
  return { readyState: 2, currentTime: 0, ...overrides } as unknown as HTMLVideoElement
}

function fakeResult(landmarks: NormalizedLandmark[]): PoseLandmarkerResult {
  return { landmarks: [landmarks] } as unknown as PoseLandmarkerResult
}

const samplePose: NormalizedLandmark[] = [{ x: 0.1, y: 0.2, z: 0.3, visibility: 1 }]

describe('usePoseLandmarker', () => {
  let rafCallback: FrameRequestCallback | null
  let detectForVideo: ReturnType<typeof vi.fn>
  let closeLandmarker: ReturnType<typeof vi.fn>
  let cancelAnimationFrame: ReturnType<typeof vi.fn>

  function stubAnimationFrame() {
    rafCallback = null
    const requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      rafCallback = cb
      return 1
    })
    cancelAnimationFrame = vi.fn()
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame)
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame)
  }

  function stubLandmarker() {
    detectForVideo = vi.fn().mockReturnValue(fakeResult(samplePose))
    closeLandmarker = vi.fn()
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    vi.mocked(PoseLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo,
      close: closeLandmarker,
    } as unknown as PoseLandmarker)
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('does nothing until enabled', () => {
    stubAnimationFrame()
    stubLandmarker()
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseLandmarker(videoRef, false))

    expect(result.current.status).toBe('loading')
    expect(FilesetResolver.forVisionTasks).not.toHaveBeenCalled()
  })

  it('loads the model and starts tracking once enabled', async () => {
    stubAnimationFrame()
    stubLandmarker()
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseLandmarker(videoRef, true))

    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })
    expect(PoseLandmarker.createFromOptions).toHaveBeenCalledWith(
      expect.objectContaining({ wasmLoaderPath: '/wasm/vision_wasm_internal.js' }),
      expect.objectContaining({ runningMode: 'VIDEO' }),
    )
    expect(detectForVideo).toHaveBeenCalledTimes(1)
    expect(result.current.landmarks).toEqual(samplePose)
  })

  it('skips re-detecting a video frame that has not advanced', async () => {
    stubAnimationFrame()
    stubLandmarker()
    const video = fakeVideo()
    const videoRef = { current: video }

    renderHook(() => usePoseLandmarker(videoRef, true))
    await waitFor(() => {
      expect(detectForVideo).toHaveBeenCalledTimes(1)
    })

    rafCallback?.(0)
    expect(detectForVideo).toHaveBeenCalledTimes(1)

    video.currentTime = 1
    rafCallback?.(0)
    expect(detectForVideo).toHaveBeenCalledTimes(2)
  })

  it('cancels the frame loop and closes the landmarker on unmount', async () => {
    stubAnimationFrame()
    stubLandmarker()
    const videoRef = { current: fakeVideo() }

    const { result, unmount } = renderHook(() => usePoseLandmarker(videoRef, true))
    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })

    unmount()

    expect(cancelAnimationFrame).toHaveBeenCalledWith(1)
    expect(closeLandmarker).toHaveBeenCalledTimes(1)
  })

  it('surfaces an error when the model fails to load', async () => {
    stubAnimationFrame()
    vi.mocked(FilesetResolver.forVisionTasks).mockRejectedValue(new Error('WASM load failed'))
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseLandmarker(videoRef, true))

    await waitFor(() => {
      expect(result.current.status).toBe('error')
    })
    expect(result.current.error).toBe('WASM load failed')
  })
})
