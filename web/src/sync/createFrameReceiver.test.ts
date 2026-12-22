import { describe, expect, it } from 'vitest'
import type { PoseFrame } from '../shared'
import { packPoseFrame } from './packPoseFrame'
import { createFrameReceiver } from './createFrameReceiver'

function frame(seq: number): PoseFrame {
  return { seq, t: seq * 33, head: [0, 0, 0, 1], face: {}, joints: {} }
}

describe('createFrameReceiver', () => {
  it('applies frames that arrive in increasing seq order', () => {
    const receiver = createFrameReceiver()

    expect(receiver.receive(packPoseFrame(frame(1)))).toEqual(frame(1))
    expect(receiver.receive(packPoseFrame(frame(2)))).toEqual(frame(2))
  })

  it('drops a frame at or before the last one applied', () => {
    const receiver = createFrameReceiver()
    receiver.receive(packPoseFrame(frame(5)))

    expect(receiver.receive(packPoseFrame(frame(5)))).toBeNull()
    expect(receiver.receive(packPoseFrame(frame(3)))).toBeNull()
  })

  it('still applies a later frame after dropping an out-of-order one', () => {
    const receiver = createFrameReceiver()
    receiver.receive(packPoseFrame(frame(5)))
    receiver.receive(packPoseFrame(frame(3))) // dropped

    expect(receiver.receive(packPoseFrame(frame(6)))).toEqual(frame(6))
  })

  it('drops malformed messages without affecting the last-applied seq', () => {
    const receiver = createFrameReceiver()
    receiver.receive(packPoseFrame(frame(5)))

    expect(receiver.receive('not json')).toBeNull()
    expect(receiver.receive(packPoseFrame(frame(6)))).toEqual(frame(6))
  })
})
