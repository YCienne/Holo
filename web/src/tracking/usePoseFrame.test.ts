import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { FaceLandmarker, FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { FaceLandmarkerResult, PoseLandmarkerResult } from '@mediapipe/tasks-vision'
import { usePoseFrame } from './usePoseFrame'

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  PoseLandmarker: { createFromOptions: vi.fn() },
  FaceLandmarker: { createFromOptions: vi.fn() },
}))

function fakeVideo(overrides: Partial<HTMLVideoElement> = {}) {
  return { readyState: 2, currentTime: 0, ...overrides } as unknown as HTMLVideoElement
}

function fakePoseResult(): PoseLandmarkerResult {
  return { worldLandmarks: [[{ x: 0, y: 0, z: 0, visibility: 1 }]] } as unknown as PoseLandmarkerResult
}

function fakeFaceResult(): FaceLandmarkerResult {
  return {
    faceBlendshapes: [{ categories: [{ categoryName: 'jawOpen', score: 0.1 }] }],
    facialTransformationMatrixes: [{ rows: 4, columns: 4, data: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }],
  } as unknown as FaceLandmarkerResult
}

describe('usePoseFrame', () => {
  let rafCallback: FrameRequestCallback | null
  let detectPose: ReturnType<typeof vi.fn>
  let detectFace: ReturnType<typeof vi.fn>
  let closePose: ReturnType<typeof vi.fn>
  let closeFace: ReturnType<typeof vi.fn>
  let requestAnimationFrame: ReturnType<typeof vi.fn>
  let cancelAnimationFrame: ReturnType<typeof vi.fn>

  function stubAnimationFrame() {
    rafCallback = null
    requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      rafCallback = cb
      return 1
    })
    cancelAnimationFrame = vi.fn()
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame)
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame)
  }

  function stubLandmarkers() {
    detectPose = vi.fn().mockReturnValue(fakePoseResult())
    detectFace = vi.fn().mockReturnValue(fakeFaceResult())
    closePose = vi.fn()
    closeFace = vi.fn()
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    vi.mocked(PoseLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo: detectPose,
      close: closePose,
    } as unknown as PoseLandmarker)
    vi.mocked(FaceLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo: detectFace,
      close: closeFace,
    } as unknown as FaceLandmarker)
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('does nothing until enabled', () => {
    stubAnimationFrame()
    stubLandmarkers()
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, false))

    expect(result.current.status).toBe('loading')
    expect(FilesetResolver.forVisionTasks).not.toHaveBeenCalled()
  })

  it('does not log tracking data to the console by default, even once logging would otherwise fire', async () => {
    // Explicit, not relying on the var being unset in the ambient
    // environment -- a developer's local .env could set it to 'true'
    // and this test should still prove the default-off behavior.
    vi.stubEnv('VITE_DEBUG_TRACKING_LOG', 'false')
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})
    stubAnimationFrame()
    stubLandmarkers()
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))
    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })

    // The first frame runs at t=0, well inside the 500ms log-throttle
    // window -- asserting right after it would prove nothing about the
    // debug-flag guard, since the throttle alone already suppresses
    // logging that early. Advance past the interval and process another
    // frame before asserting.
    now += 600
    videoRef.current.currentTime = 1
    act(() => {
      rafCallback?.(0)
    })

    // Full joint positions, head orientation and every face blendshape
    // score would otherwise be readable to anyone with console access
    // for as long as the hologram is on.
    expect(consoleLog).not.toHaveBeenCalled()
  })

  it('logs tracking data to the console when explicitly opted in', async () => {
    vi.stubEnv('VITE_DEBUG_TRACKING_LOG', 'true')
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})
    stubAnimationFrame()
    stubLandmarkers()
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))
    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })

    now += 600
    videoRef.current.currentTime = 1
    act(() => {
      rafCallback?.(0)
    })

    expect(consoleLog).toHaveBeenCalledWith('[tracking] pose frame', expect.anything())
  })

  it('loads both landmarkers and starts tracking once enabled', async () => {
    stubAnimationFrame()
    stubLandmarkers()
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))

    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })
    expect(detectPose).toHaveBeenCalledTimes(1)
    expect(detectFace).toHaveBeenCalledTimes(1)
    expect(result.current.frame).not.toBeNull()
    expect(result.current.frame?.face).toEqual({ jawOpen: 0.1 })
    expect(result.current.frame?.seq).toBe(0)
    expect(result.current.frameRef.current).toBe(result.current.frame)
  })

  it('increments seq on each detected frame', async () => {
    stubAnimationFrame()
    stubLandmarkers()
    const video = fakeVideo()
    const videoRef = { current: video }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))
    await waitFor(() => {
      expect(result.current.frame?.seq).toBe(0)
    })

    video.currentTime = 1
    rafCallback?.(0)
    await waitFor(() => {
      expect(result.current.frame?.seq).toBe(1)
    })
    expect(result.current.frameRef.current).toBe(result.current.frame)
  })

  it('keeps seq counting across a hologram pause and resume instead of restarting at 0', async () => {
    stubAnimationFrame()
    stubLandmarkers()
    const video = fakeVideo()
    const videoRef = { current: video }

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => usePoseFrame(videoRef, enabled),
      { initialProps: { enabled: true } },
    )
    await waitFor(() => {
      expect(result.current.frame?.seq).toBe(0)
    })
    video.currentTime = 1
    rafCallback?.(0)
    await waitFor(() => {
      expect(result.current.frame?.seq).toBe(1)
    })

    rerender({ enabled: false }) // hologram off: tracking stops
    rerender({ enabled: true }) // hologram on again: tracking restarts

    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })
    await waitFor(() => {
      expect(result.current.frame?.seq).toBe(2)
    })
  })

  it('skips re-detecting a video frame that has not advanced', async () => {
    stubAnimationFrame()
    stubLandmarkers()
    const video = fakeVideo()
    const videoRef = { current: video }

    renderHook(() => usePoseFrame(videoRef, true))
    await waitFor(() => {
      expect(detectPose).toHaveBeenCalledTimes(1)
    })

    rafCallback?.(0)
    expect(detectPose).toHaveBeenCalledTimes(1)

    video.currentTime = 1
    rafCallback?.(0)
    expect(detectPose).toHaveBeenCalledTimes(2)
  })

  it('cancels the frame loop and closes both landmarkers on unmount', async () => {
    stubAnimationFrame()
    stubLandmarkers()
    const videoRef = { current: fakeVideo() }

    const { result, unmount } = renderHook(() => usePoseFrame(videoRef, true))
    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })

    unmount()

    expect(cancelAnimationFrame).toHaveBeenCalledWith(1)
    expect(closePose).toHaveBeenCalledTimes(1)
    expect(closeFace).toHaveBeenCalledTimes(1)
  })

  it('surfaces an error and stops the loop when a detector throws mid-frame', async () => {
    stubAnimationFrame()
    stubLandmarkers()
    const video = fakeVideo()
    const videoRef = { current: video }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))
    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })

    detectPose.mockImplementation(() => {
      throw new Error('GPU context lost')
    })
    video.currentTime = 1
    rafCallback?.(0)

    await waitFor(() => {
      expect(result.current.status).toBe('error')
    })
    expect(result.current.error).toBe('GPU context lost')
    // The loop doesn't reschedule itself after an error: the request that
    // was already pending (from the successful frame before this one) is
    // the last one made.
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1)
    // Both landmarkers are closed on the failure path too, not just on
    // unmount/disable -- otherwise they'd leak for as long as the
    // component stays mounted and enabled after the loop has already died.
    expect(closePose).toHaveBeenCalledTimes(1)
    expect(closeFace).toHaveBeenCalledTimes(1)
  })

  it('clears a previous error once tracking is disabled and successfully re-enabled', async () => {
    stubAnimationFrame()
    stubLandmarkers()
    const video = fakeVideo()
    const videoRef = { current: video }

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => usePoseFrame(videoRef, enabled),
      { initialProps: { enabled: true } },
    )
    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })

    detectPose.mockImplementation(() => {
      throw new Error('GPU context lost')
    })
    video.currentTime = 1
    rafCallback?.(0)
    await waitFor(() => {
      expect(result.current.error).toBe('GPU context lost')
    })

    detectPose.mockReturnValue(fakePoseResult())
    rerender({ enabled: false }) // disable
    rerender({ enabled: true }) // and successfully retry

    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })
    expect(result.current.error).toBeNull()
  })

  it('surfaces an error when the model fails to load', async () => {
    stubAnimationFrame()
    vi.mocked(FilesetResolver.forVisionTasks).mockRejectedValue(new Error('WASM load failed'))
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))

    await waitFor(() => {
      expect(result.current.status).toBe('error')
    })
    expect(result.current.error).toBe('WASM load failed')
  })

  it('times out instead of hanging forever when the WASM runtime fetch stalls', async () => {
    stubAnimationFrame()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.mocked(FilesetResolver.forVisionTasks).mockReturnValue(new Promise(() => {}))
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))

    await act(async () => {
      await vi.runAllTimersAsync()
    })

    expect(result.current.status).toBe('error')
    expect(result.current.error).toBe('Timed out loading the tracking runtime')

    vi.useRealTimers()
  })

  it('times out instead of hanging forever when a landmarker model fetch stalls', async () => {
    stubAnimationFrame()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    vi.mocked(PoseLandmarker.createFromOptions).mockReturnValue(new Promise(() => {}))
    vi.mocked(FaceLandmarker.createFromOptions).mockReturnValue(new Promise(() => {}))
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))

    await act(async () => {
      await vi.runAllTimersAsync()
    })

    expect(result.current.status).toBe('error')
    expect(result.current.error).toBe('Timed out loading the pose model')

    vi.useRealTimers()
  })

  it('closes a landmarker that finishes loading after its own timeout already fired', async () => {
    stubAnimationFrame()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    const poseLoadControl: { resolve: ((pose: PoseLandmarker) => void) | null } = { resolve: null }
    vi.mocked(PoseLandmarker.createFromOptions).mockReturnValue(
      new Promise((resolve) => {
        poseLoadControl.resolve = resolve
      }),
    )
    vi.mocked(FaceLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo: vi.fn().mockReturnValue(fakeFaceResult()),
      close: vi.fn(),
    } as unknown as FaceLandmarker)
    const videoRef = { current: fakeVideo() }

    renderHook(() => usePoseFrame(videoRef, true))

    await act(async () => {
      await vi.runAllTimersAsync()
    })

    const closeLatePose = vi.fn()
    poseLoadControl.resolve?.({ detectForVideo: vi.fn(), close: closeLatePose } as unknown as PoseLandmarker)
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(closeLatePose).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('cancels pending load timers on unmount so they do not fire after the hook is gone', () => {
    stubAnimationFrame()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.mocked(FilesetResolver.forVisionTasks).mockReturnValue(new Promise(() => {}))
    const videoRef = { current: fakeVideo() }

    const { unmount } = renderHook(() => usePoseFrame(videoRef, true))
    expect(vi.getTimerCount()).toBeGreaterThan(0)

    unmount()

    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  })

  it('closes the landmarker that did create successfully when the other one fails to load', async () => {
    stubAnimationFrame()
    const closePose = vi.fn()
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    vi.mocked(PoseLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo: vi.fn(),
      close: closePose,
    } as unknown as PoseLandmarker)
    vi.mocked(FaceLandmarker.createFromOptions).mockRejectedValue(new Error('face model load failed'))
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))

    await waitFor(() => {
      expect(result.current.status).toBe('error')
    })
    expect(result.current.error).toBe('face model load failed')
    expect(closePose).toHaveBeenCalledTimes(1)
  })

  it('surfaces a creation failure without waiting for a landmarker that never settles', async () => {
    stubAnimationFrame()
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    vi.mocked(FaceLandmarker.createFromOptions).mockRejectedValue(new Error('face model load failed'))
    vi.mocked(PoseLandmarker.createFromOptions).mockReturnValue(new Promise(() => {}))
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))

    await waitFor(() => {
      expect(result.current.status).toBe('error')
    })
    expect(result.current.error).toBe('face model load failed')
  })

  it('reports whichever creation failed first, not always the pose landmarker', async () => {
    stubAnimationFrame()
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    vi.mocked(FaceLandmarker.createFromOptions).mockRejectedValue(new Error('face model load failed'))
    vi.mocked(PoseLandmarker.createFromOptions).mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          setTimeout(() => {
            reject(new Error('pose model load failed'))
          }, 10)
        }),
    )
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))

    await waitFor(() => {
      expect(result.current.status).toBe('error')
    })
    // Face rejects first (immediately); pose rejects 10ms later. The
    // reported error is face's -- whichever actually failed first -- not
    // pose's, even though pose is created first in source order.
    expect(result.current.error).toBe('face model load failed')
  })

  it('retries on the CPU delegate when the GPU delegate fails to initialize for either landmarker', async () => {
    stubAnimationFrame()
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    vi.mocked(PoseLandmarker.createFromOptions).mockImplementation((_vision, options) => {
      if (options.baseOptions?.delegate === 'GPU') return Promise.reject(new Error('GPU not supported'))
      if (options.baseOptions?.delegate !== 'CPU') {
        throw new Error(`unexpected delegate: ${String(options.baseOptions?.delegate)}`)
      }
      return Promise.resolve({
        detectForVideo: vi.fn().mockReturnValue(fakePoseResult()),
        close: vi.fn(),
      } as unknown as PoseLandmarker)
    })
    vi.mocked(FaceLandmarker.createFromOptions).mockImplementation((_vision, options) => {
      if (options.baseOptions?.delegate === 'GPU') return Promise.reject(new Error('GPU not supported'))
      if (options.baseOptions?.delegate !== 'CPU') {
        throw new Error(`unexpected delegate: ${String(options.baseOptions?.delegate)}`)
      }
      return Promise.resolve({
        detectForVideo: vi.fn().mockReturnValue(fakeFaceResult()),
        close: vi.fn(),
      } as unknown as FaceLandmarker)
    })
    const videoRef = { current: fakeVideo() }

    const { result } = renderHook(() => usePoseFrame(videoRef, true))

    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })
    expect(result.current.error).toBeNull()
    expect(vi.mocked(PoseLandmarker.createFromOptions)).toHaveBeenCalledTimes(2)
    expect(vi.mocked(FaceLandmarker.createFromOptions)).toHaveBeenCalledTimes(2)
  })

  it('does not start a CPU retry once the effect has already been cancelled', async () => {
    stubAnimationFrame()
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    const poseGpuControl: { reject: ((error: Error) => void) | null } = { reject: null }
    vi.mocked(PoseLandmarker.createFromOptions).mockImplementation((_vision, options) => {
      if (options.baseOptions?.delegate === 'GPU') {
        return new Promise((_resolve, reject) => {
          poseGpuControl.reject = reject
        })
      }
      throw new Error('CPU retry should not have been attempted')
    })
    vi.mocked(FaceLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo: vi.fn().mockReturnValue(fakeFaceResult()),
      close: vi.fn(),
    } as unknown as FaceLandmarker)
    const videoRef = { current: fakeVideo() }

    const { unmount } = renderHook(() => usePoseFrame(videoRef, true))
    unmount()
    poseGpuControl.reject?.(new Error('GPU not supported'))

    // Let the rejection's continuation run. If it incorrectly started a
    // CPU retry, createFromOptions would have been called a second time.
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(vi.mocked(PoseLandmarker.createFromOptions)).toHaveBeenCalledTimes(1)
  })

  it('closes a landmarker that already created successfully even if its sibling never settles', async () => {
    stubAnimationFrame()
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    const closePose = vi.fn()
    vi.mocked(PoseLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo: vi.fn().mockReturnValue(fakePoseResult()),
      close: closePose,
    } as unknown as PoseLandmarker)
    vi.mocked(FaceLandmarker.createFromOptions).mockReturnValue(new Promise(() => {}))
    const videoRef = { current: fakeVideo() }

    const { unmount } = renderHook(() => usePoseFrame(videoRef, true))
    unmount()

    await waitFor(() => {
      expect(closePose).toHaveBeenCalledTimes(1)
    })
  })
})
