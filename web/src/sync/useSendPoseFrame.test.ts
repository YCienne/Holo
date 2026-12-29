import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { PoseFrame } from '../shared'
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
      useSendPoseFrame(channel, frame(1), true)
    })

    expect(channel.send).toHaveBeenCalledWith(packPoseFrame(frame(1)))
  })

  it('does not send when disabled (hologram off)', () => {
    const channel = fakeOpenChannel()
    renderHook(() => {
      useSendPoseFrame(channel, frame(1), false)
    })

    expect(channel.send).not.toHaveBeenCalled()
  })

  it('does not throw when there is no channel', () => {
    expect(() => {
      renderHook(() => {
        useSendPoseFrame(null, frame(1), true)
      })
    }).not.toThrow()
  })

  it('does not send when the channel is not open yet', () => {
    const channel = { readyState: 'connecting', send: vi.fn() } as unknown as RTCDataChannel
    renderHook(() => {
      useSendPoseFrame(channel, frame(1), true)
    })

    expect(channel.send).not.toHaveBeenCalled()
  })

  it('does not send when there is no frame yet', () => {
    const channel = fakeOpenChannel()
    renderHook(() => {
      useSendPoseFrame(channel, null, true)
    })

    expect(channel.send).not.toHaveBeenCalled()
  })

  it('sends again when a new frame arrives', () => {
    const channel = fakeOpenChannel()
    const { rerender } = renderHook(
      ({ f }: { f: PoseFrame | null }) => {
        useSendPoseFrame(channel, f, true)
      },
      { initialProps: { f: frame(1) } },
    )

    rerender({ f: frame(2) })

    expect(channel.send).toHaveBeenNthCalledWith(1, packPoseFrame(frame(1)))
    expect(channel.send).toHaveBeenNthCalledWith(2, packPoseFrame(frame(2)))
  })
})
