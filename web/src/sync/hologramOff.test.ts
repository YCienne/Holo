import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { usePoseFrame } from '../tracking'
import { FakeDetectorWorker, latestDetectorWorker, stubDetectorWorkers } from '../tracking/testSupport/fakeDetectorWorker'
import { useSendPoseFrame } from './useSendPoseFrame'

// This is the required test from CLAUDE.md non-negotiable #2: turning the
// hologram off must stop tracking and stop sending pose frames at the
// source. It wires the real tracking hook straight into the real sending
// hook (as the call screen will), so the guarantee is proven end to end,
// not just within each hook's own unit tests.

function fakeVideo(): HTMLVideoElement {
  return { readyState: 2, currentTime: 0 } as unknown as HTMLVideoElement
}

function emitDetections() {
  act(() => {
    latestDetectorWorker('face').emit({ type: 'detected', t: 1, detection: { head: [0, 0, 0, 1], face: {} } })
    latestDetectorWorker('pose').emit({ type: 'detected', t: 1, detection: {} })
  })
}

describe('hologram off stops sending pose frames at the source', () => {
  let cancelAnimationFrame: ReturnType<typeof vi.fn>

  function stubAnimationFrame() {
    const requestAnimationFrame = vi.fn().mockReturnValue(1)
    cancelAnimationFrame = vi.fn()
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrame)
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrame)
  }

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('never sends while off, sends once tracking starts, and stops again when turned off', async () => {
    stubAnimationFrame()
    stubDetectorWorkers()
    const videoRef = { current: fakeVideo() }
    const channel = { readyState: 'open', send: vi.fn() } as unknown as RTCDataChannel

    const { result, rerender } = renderHook(
      ({ hologramOn }: { hologramOn: boolean }) => {
        const tracking = usePoseFrame(videoRef, hologramOn)
        useSendPoseFrame(channel, tracking.frame, hologramOn, 'normal')
        return tracking
      },
      { initialProps: { hologramOn: false } },
    )

    // Hologram starts off: tracking never starts, nothing is sent.
    expect(result.current.status).toBe('loading')
    expect(FakeDetectorWorker.instances).toHaveLength(0)
    expect(channel.send).not.toHaveBeenCalled()

    // Turning it on starts tracking, which produces and sends a frame.
    rerender({ hologramOn: true })
    await waitFor(() => {
      expect(result.current.status).toBe('tracking')
    })
    emitDetections()
    expect(channel.send).toHaveBeenCalledTimes(1)

    // Turning it back off stops the tracking loop (both workers terminated,
    // animation frame cancelled) and stops sending, even if a result that
    // was already on its way from a worker still arrives.
    vi.mocked(channel.send).mockClear()
    rerender({ hologramOn: false })
    emitDetections()

    for (const worker of FakeDetectorWorker.instances) expect(worker.terminate).toHaveBeenCalled()
    expect(cancelAnimationFrame).toHaveBeenCalled()
    expect(channel.send).not.toHaveBeenCalled()

    // Turning it on again must not resend the pose from before the pause.
    rerender({ hologramOn: true })
    expect(channel.send).not.toHaveBeenCalled()
  })
})
