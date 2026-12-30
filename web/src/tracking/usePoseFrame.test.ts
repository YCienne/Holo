import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { JointReadings } from './poseFrame'
import { FakeDetectorWorker, latestDetectorWorker, stubDetectorWorkers } from './testSupport/fakeDetectorWorker'
import { usePoseFrame } from './usePoseFrame'

const JOINTS: JointReadings = { nose: { x: 0, y: 1, z: 0, visibility: 1 } }

describe('usePoseFrame', () => {
  let runAnimationFrame: () => void
  let cancelAnimationFrame: ReturnType<typeof vi.fn>
  let video: { readyState: number; currentTime: number }
  let videoRef: { current: HTMLVideoElement }

  beforeEach(() => {
    stubDetectorWorkers()
    let callback: FrameRequestCallback | null = null
    runAnimationFrame = () => callback?.(0)
    cancelAnimationFrame = vi.fn()
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        callback = cb
        return 1
      }),
    )
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame)
    video = { readyState: 2, currentTime: 1 }
    videoRef = { current: video as unknown as HTMLVideoElement }
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  async function renderTracking() {
    const rendered = renderHook(({ enabled }: { enabled: boolean }) => usePoseFrame(videoRef, enabled), {
      initialProps: { enabled: true },
    })
    await act(async () => {
      await Promise.resolve()
    })
    return rendered
  }

  function emitFace(jawOpen: number) {
    act(() => {
      latestDetectorWorker('face').emit({
        type: 'detected',
        t: 0,
        detection: { head: [0, 0, 0, 1], face: { jawOpen } },
      })
    })
  }

  function emitPose(t: number) {
    act(() => {
      latestDetectorWorker('pose').emit({ type: 'detected', t, detection: JOINTS })
    })
  }

  it('does nothing until enabled', () => {
    const { result } = renderHook(() => usePoseFrame(videoRef, false))
    expect(result.current.status).toBe('loading')
    expect(FakeDetectorWorker.instances).toHaveLength(0)
  })

  it('is tracking only once both detectors are ready', () => {
    stubDetectorWorkers({ autoReady: false })
    const { result } = renderHook(() => usePoseFrame(videoRef, true))
    expect(FakeDetectorWorker.instances).toHaveLength(2)

    act(() => {
      latestDetectorWorker('face').emit({ type: 'ready' })
    })
    expect(result.current.status).toBe('loading')
    act(() => {
      latestDetectorWorker('pose').emit({ type: 'ready' })
    })
    expect(result.current.status).toBe('tracking')
  })

  it('offers each new video frame to both detectors', async () => {
    await renderTracking()
    expect(latestDetectorWorker('pose').detectCommands).toHaveLength(1)
    expect(latestDetectorWorker('face').detectCommands).toHaveLength(1)

    emitFace(0.1)
    video.currentTime = 2
    await act(async () => {
      runAnimationFrame()
      await Promise.resolve()
    })
    // The pose detector is still busy with the first frame, so only the
    // face detector takes the second.
    expect(latestDetectorWorker('pose').detectCommands).toHaveLength(1)
    expect(latestDetectorWorker('face').detectCommands).toHaveLength(2)
  })

  it('builds one PoseFrame per pose result, paired with the newest face result', async () => {
    const { result } = await renderTracking()

    emitPose(10) // no face result yet, so there is nothing to pair it with
    expect(result.current.frame).toBeNull()

    emitFace(0.1)
    emitFace(0.2)
    emitPose(20)
    expect(result.current.frame).toEqual({
      seq: 0,
      t: 20,
      head: [0, 0, 0, 1],
      face: { jawOpen: 0.2 },
      joints: JOINTS,
    })
    expect(result.current.frameRef.current).toBe(result.current.frame)

    emitPose(30)
    expect(result.current.frame?.seq).toBe(1)
    expect(result.current.frameRef.current).toBe(result.current.frame)
  })

  it('stops both workers when disabled, and ignores results that arrive late', async () => {
    const { result, rerender } = await renderTracking()
    emitFace(0.1)
    emitPose(10)
    const pose = latestDetectorWorker('pose')
    const face = latestDetectorWorker('face')

    rerender({ enabled: false })

    expect(cancelAnimationFrame).toHaveBeenCalledWith(1)
    expect(pose.terminate).toHaveBeenCalledTimes(1)
    expect(face.terminate).toHaveBeenCalledTimes(1)
    emitPose(20)
    expect(result.current.frame).toBeNull()
    expect(result.current.frameRef.current).toBeNull()
    expect(result.current.status).toBe('loading')
  })

  it('stops both workers on unmount', async () => {
    const { unmount } = await renderTracking()
    unmount()
    for (const worker of FakeDetectorWorker.instances) expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('keeps seq counting across a hologram pause and resume instead of restarting at 0', async () => {
    const { result, rerender } = await renderTracking()
    emitFace(0.1)
    emitPose(10)
    expect(result.current.frame?.seq).toBe(0)

    rerender({ enabled: false })
    rerender({ enabled: true })
    await act(async () => {
      await Promise.resolve()
    })
    emitFace(0.1)
    emitPose(20)
    expect(result.current.frame?.seq).toBe(1)
  })

  it('surfaces an error and stops both workers when one detector fails, then recovers on a retry', async () => {
    const { result, rerender } = await renderTracking()
    act(() => {
      latestDetectorWorker('pose').emit({ type: 'detect-failed', message: 'GPU context lost' })
    })

    expect(result.current.status).toBe('error')
    expect(result.current.error).toBe('GPU context lost')
    expect(latestDetectorWorker('pose').terminate).toHaveBeenCalled()
    expect(latestDetectorWorker('face').terminate).toHaveBeenCalled()

    rerender({ enabled: false })
    rerender({ enabled: true })
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.status).toBe('tracking')
    expect(result.current.error).toBeNull()
  })

  // Full joint positions, head orientation and every face blendshape score
  // would otherwise be readable to anyone with console access.
  it.each([
    ['false', 0],
    ['true', 1],
  ])('with VITE_DEBUG_TRACKING_LOG=%s, logs tracking data %i times', async (flag, times) => {
    vi.stubEnv('VITE_DEBUG_TRACKING_LOG', flag)
    // Past the log throttle's interval, so only the flag decides.
    vi.spyOn(performance, 'now').mockReturnValue(600)
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {})
    await renderTracking()
    emitFace(0.1)
    emitPose(10)

    expect(consoleLog).toHaveBeenCalledTimes(times)
  })
})
