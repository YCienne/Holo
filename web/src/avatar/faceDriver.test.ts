import { describe, expect, it, vi } from 'vitest'
import type { VRM } from '@pixiv/three-vrm'
import type { PoseFrame } from '../shared'
import { applyFaceFrame } from './faceDriver'

function fakeFrame(overrides: Partial<PoseFrame> = {}): PoseFrame {
  return { seq: 0, t: 0, head: [0, 0, 0, 1], face: {}, joints: {}, ...overrides }
}

describe('applyFaceFrame', () => {
  it('sets the head bone quaternion from the frame', () => {
    const quaternionSet = vi.fn()
    const vrm = {
      humanoid: { getNormalizedBoneNode: vi.fn().mockReturnValue({ quaternion: { set: quaternionSet } }) },
      expressionManager: null,
    } as unknown as VRM

    applyFaceFrame(vrm, fakeFrame({ head: [0.1, 0.2, 0.3, 0.9] }))

    expect(vrm.humanoid.getNormalizedBoneNode).toHaveBeenCalledWith('head')
    expect(quaternionSet).toHaveBeenCalledWith(0.1, 0.2, 0.3, 0.9)
  })

  it('does nothing to the head when the humanoid has no head bone', () => {
    const vrm = {
      humanoid: { getNormalizedBoneNode: vi.fn().mockReturnValue(null) },
      expressionManager: null,
    } as unknown as VRM

    expect(() => {
      applyFaceFrame(vrm, fakeFrame())
    }).not.toThrow()
  })

  it('forwards mapped blendshapes to the expression manager', () => {
    const setValue = vi.fn()
    const vrm = {
      humanoid: { getNormalizedBoneNode: vi.fn().mockReturnValue(null) },
      expressionManager: { setValue },
    } as unknown as VRM

    applyFaceFrame(vrm, fakeFrame({ face: { jawOpen: 0.5 } }))

    expect(setValue).toHaveBeenCalledWith('aa', 0.5)
  })

  it('does nothing to expressions when the VRM has no expression manager', () => {
    const vrm = {
      humanoid: { getNormalizedBoneNode: vi.fn().mockReturnValue(null) },
      expressionManager: null,
    } as unknown as VRM

    expect(() => {
      applyFaceFrame(vrm, fakeFrame({ face: { jawOpen: 0.5 } }))
    }).not.toThrow()
  })
})
