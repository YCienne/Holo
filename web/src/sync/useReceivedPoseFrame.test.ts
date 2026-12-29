import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { PoseFrame } from '../shared'
import { packPoseFrame } from './packPoseFrame'
import { useReceivedPoseFrame } from './useReceivedPoseFrame'

type MessageListener = (event: { data: unknown }) => void

class FakeDataChannel {
  private listeners: Partial<Record<string, MessageListener[]>> = {}

  addEventListener(type: string, listener: MessageListener): void {
    const forType = (this.listeners[type] ??= [])
    forType.push(listener)
  }

  removeEventListener(type: string, listener: MessageListener): void {
    this.listeners[type] = (this.listeners[type] ?? []).filter((candidate) => candidate !== listener)
  }

  dispatch(data: unknown): void {
    for (const listener of this.listeners.message ?? []) listener({ data })
  }
}

function frame(seq: number): PoseFrame {
  return { seq, t: seq * 33, head: [0, 0, 0, 1], face: {}, joints: {} }
}

describe('useReceivedPoseFrame', () => {
  it('returns null when there is no channel', () => {
    const { result } = renderHook(() => useReceivedPoseFrame(null))
    expect(result.current.frame).toBeNull()
    expect(result.current.frameRef.current).toBeNull()
  })

  it('exposes the latest valid frame received on the channel', () => {
    const channel = new FakeDataChannel()
    const { result } = renderHook(() => useReceivedPoseFrame(channel as unknown as RTCDataChannel))

    act(() => {
      channel.dispatch(packPoseFrame(frame(1)))
    })

    expect(result.current.frame).toEqual(frame(1))
    expect(result.current.frameRef.current).toEqual(frame(1))
  })

  it('drops a frame older than the last one applied', () => {
    const channel = new FakeDataChannel()
    const { result } = renderHook(() => useReceivedPoseFrame(channel as unknown as RTCDataChannel))

    act(() => {
      channel.dispatch(packPoseFrame(frame(5)))
    })
    act(() => {
      channel.dispatch(packPoseFrame(frame(2)))
    })

    expect(result.current.frame).toEqual(frame(5))
    expect(result.current.frameRef.current).toEqual(frame(5))
  })

  it('resets to null when given a new channel', () => {
    const channelA = new FakeDataChannel()
    const { result, rerender } = renderHook(
      ({ channel }: { channel: RTCDataChannel | null }) => useReceivedPoseFrame(channel),
      { initialProps: { channel: channelA as unknown as RTCDataChannel } },
    )

    act(() => {
      channelA.dispatch(packPoseFrame(frame(5)))
    })
    expect(result.current.frame).toEqual(frame(5))
    expect(result.current.frameRef.current).toEqual(frame(5))

    const channelB = new FakeDataChannel()
    rerender({ channel: channelB as unknown as RTCDataChannel })

    expect(result.current.frame).toBeNull()
    expect(result.current.frameRef.current).toBeNull()
  })
})
