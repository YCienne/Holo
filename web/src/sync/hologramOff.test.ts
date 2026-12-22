import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { FaceLandmarker, FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { FaceLandmarkerResult, PoseLandmarkerResult } from '@mediapipe/tasks-vision'
import { usePoseFrame } from '../tracking'
import { useSendPoseFrame } from './useSendPoseFrame'

// This is the required test from CLAUDE.md non-negotiable #2: turning the
// hologram off must stop tracking and stop sending pose frames at the
// source. It wires the real tracking hook straight into the real sending
// hook (as the call screen will), so the guarantee is proven end to end,
// not just within each hook's own unit tests.

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  PoseLandmarker: { createFromOptions: vi.fn() },
  FaceLandmarker: { createFromOptions: vi.fn() },
}))

function fakeVideo(): HTMLVideoElement {
  return { readyState: 2, currentTime: 0 } as unknown as HTMLVideoElement
}

function fakePoseResult(): PoseLandmarkerResult {
  return { worldLandmarks: [[{ x: 0, y: 0, z: 0, visibility: 1 }]] } as unknown as PoseLandmarkerResult
}

function fakeFaceResult(): FaceLandmarkerResult {
  return {
    faceBlendshapes: [{ categories: [] }],
    facialTransformationMatrixes: [
      { rows: 4, columns: 4, data: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    ],
  } as unknown as FaceLandmarkerResult
}

describe('hologram off stops sending pose frames at the source', () => {
  let cancelAnimationFrame: ReturnType<typeof vi.fn>

  function stubAnimationFrame() {
    const requestAnimationFrame = vi.fn().mockReturnValue(1)
    cancelAnimationFrame = vi.fn()
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame)
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame)
  }

  function stubLandmarkers() {
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
      wasmLoaderPath: '/wasm/vision_wasm_internal.js',
      wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
    })
    vi.mocked(PoseLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo: vi.fn().mockReturnValue(fakePoseResult()),
      close: vi.fn(),
    } as unknown as PoseLandmarker)
    vi.mocked(FaceLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo: vi.fn().mockReturnValue(fakeFaceResult()),
      close: vi.fn(),
    } as unknown as FaceLandmarker)
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('never sends while off, sends once tracking starts, and stops again when turned off', async () => {
    stubAnimationFrame()
    stubLandmarkers()
    const videoRef = { current: fakeVideo() }
    const channel = { readyState: 'open', send: vi.fn() } as unknown as RTCDataChannel

    const { result, rerender } = renderHook(
      ({ hologramOn }: { hologramOn: boolean }) => {
        const tracking = usePoseFrame(videoRef, hologramOn)
        useSendPoseFrame(channel, tracking.frame, hologramOn)
        return tracking
      },
      { initialProps: { hologramOn: false } },
    )

    // Hologram starts off: tracking never starts, nothing is sent.
    expect(result.current.status).toBe('loading')
    expect(channel.send).not.toHaveBeenCalled()

    // Turning it on starts tracking, which produces and sends a frame.
    rerender({ hologramOn: true })
    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })
    await waitFor(() => {
      expect(channel.send).toHaveBeenCalledTimes(1)
    })

    // Turning it back off stops the tracking loop (landmarkers closed,
    // animation frame cancelled) and stops sending, even though the last
    // frame object is still sitting in state.
    vi.mocked(channel.send).mockClear()
    rerender({ hologramOn: false })

    expect(cancelAnimationFrame).toHaveBeenCalled()
    expect(channel.send).not.toHaveBeenCalled()
  })
})
