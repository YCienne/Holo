import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { PoseFrame, QualityLevel } from '../shared'
import { packPoseFrame } from './packPoseFrame'
import { useSendPoseFrame } from './useSendPoseFrame'

function frame(seq: number): PoseFrame {
  return { seq, t: seq * 33, head: [0, 0, 0, 1], face: {}, joints: {} }
}

function fakeOpenChannel(): RTCDataChannel {
  return { readyState: 'open', send: vi.fn() } as unknown as RTCDataChannel
}

describe('useSendPoseFrame', () => {
  it('sends the frame over the channel when enabled and open', () => {
    const channel = fakeOpenChannel()
    renderHook(() => {
      useSendPoseFrame(channel, frame(1), true, 'normal')
    })

    expect(channel.send).toHaveBeenCalledWith(packPoseFrame(frame(1)))
  })

  it('does not send when disabled (hologram off)', () => {
    const channel = fakeOpenChannel()
    renderHook(() => {
      useSendPoseFrame(channel, frame(1), false, 'normal')
    })

    expect(channel.send).not.toHaveBeenCalled()
  })

  it('does not throw when there is no channel', () => {
    expect(() => {
      renderHook(() => {
        useSendPoseFrame(null, frame(1), true, 'normal')
      })
    }).not.toThrow()
  })

  it('does not send when the channel is not open yet', () => {
    const channel = { readyState: 'connecting', send: vi.fn() } as unknown as RTCDataChannel
    renderHook(() => {
      useSendPoseFrame(channel, frame(1), true, 'normal')
    })

    expect(channel.send).not.toHaveBeenCalled()
  })

  it('does not send when there is no frame yet', () => {
    const channel = fakeOpenChannel()
    renderHook(() => {
      useSendPoseFrame(channel, null, true, 'normal')
    })

    expect(channel.send).not.toHaveBeenCalled()
  })

  it('sends again when a new frame arrives', () => {
    const channel = fakeOpenChannel()
    const { rerender } = renderHook(
      ({ f }: { f: PoseFrame | null }) => {
        useSendPoseFrame(channel, f, true, 'normal')
      },
      { initialProps: { f: frame(1) } },
    )

    rerender({ f: frame(2) })

    expect(channel.send).toHaveBeenNthCalledWith(1, packPoseFrame(frame(1)))
    expect(channel.send).toHaveBeenNthCalledWith(2, packPoseFrame(frame(2)))
  })

  describe('on a weak network', () => {
    const joint = { x: 0, y: 0, z: 0, visibility: 1 }

    function renderAtLevel(channel: RTCDataChannel, level: QualityLevel) {
      return renderHook(
        (props: { f: PoseFrame; level: QualityLevel }) => {
          useSendPoseFrame(channel, props.f, true, props.level)
        },
        { initialProps: { f: frame(0), level } },
      )
    }

    it('sends about half of 30 frames a second when reduced', () => {
      const channel = fakeOpenChannel()
      const { rerender } = renderAtLevel(channel, 'reduced')
      for (let seq = 1; seq < 60; seq += 1) rerender({ f: frame(seq), level: 'reduced' })

      const sent = vi.mocked(channel.send).mock.calls.length
      expect(sent).toBeGreaterThanOrEqual(29)
      expect(sent).toBeLessThanOrEqual(31)
    })

    it('leaves out the legs when reduced', () => {
      const channel = fakeOpenChannel()
      const { rerender } = renderAtLevel(channel, 'reduced')
      rerender({ f: { ...frame(10), joints: { nose: joint, leftKnee: joint } }, level: 'reduced' })

      expect(channel.send).toHaveBeenLastCalledWith(packPoseFrame({ ...frame(10), joints: { nose: joint } }))
    })

    it('sends nothing while frozen, and starts again afterwards', () => {
      const channel = fakeOpenChannel()
      const { rerender } = renderAtLevel(channel, 'frozen')
      rerender({ f: frame(1), level: 'frozen' })
      expect(channel.send).not.toHaveBeenCalled()

      rerender({ f: frame(2), level: 'normal' })
      expect(channel.send).toHaveBeenCalledExactlyOnceWith(packPoseFrame(frame(2)))
    })

    it('does not send the same frame twice when only the level changes', () => {
      const channel = fakeOpenChannel()
      const f = frame(1)
      const { rerender } = renderAtLevel(channel, 'normal')
      rerender({ f, level: 'normal' })
      rerender({ f, level: 'reduced' })

      expect(channel.send).toHaveBeenCalledTimes(2) // frames 0 and 1, once each
    })
  })
})
