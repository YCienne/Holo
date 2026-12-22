import { describe, expect, it, vi } from 'vitest'
import { Object3D, Quaternion } from 'three'
import type { VRM } from '@pixiv/three-vrm'
import type { PoseFrame } from '../shared'
import { applyFaceFrame } from './faceDriver'

function fakeFrame(overrides: Partial<PoseFrame> = {}): PoseFrame {
  return { seq: 0, t: 0, head: [0, 0, 0, 1], face: {}, joints: {}, ...overrides }
}

// A real Three.js parent-child pair, so getWorldQuaternion/updateWorldMatrix
// actually compose -- a plain { quaternion: { set } } mock can't exercise that.
function fakeVrmWithNeckAndHead(neckLocalRotation: Quaternion) {
  const neckNode = new Object3D()
  neckNode.quaternion.copy(neckLocalRotation)
  const headNode = new Object3D()
  neckNode.add(headNode)

  const nodes: Record<string, Object3D> = { neck: neckNode, head: headNode }
  const vrm = {
    humanoid: { getNormalizedBoneNode: vi.fn((name: string) => nodes[name] ?? null) },
    expressionManager: null,
  } as unknown as VRM
  return { vrm, neckNode, headNode }
}

describe('applyFaceFrame', () => {
  it("sets the head bone's local rotation relative to neck, not frame.head directly", () => {
    // Neck already carries a 90-degree rotation from body retargeting.
    const neckLocalRotation = new Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
    const { vrm, headNode } = fakeVrmWithNeckAndHead(neckLocalRotation)
    const headWorldRotation = new Quaternion(0.1, 0.2, 0.3, 0.9).normalize()

    applyFaceFrame(vrm, fakeFrame({ head: [headWorldRotation.x, headWorldRotation.y, headWorldRotation.z, headWorldRotation.w] }))

    // Composed with neck, the head bone should end up at the tracked
    // ABSOLUTE orientation -- not neck's rotation applied on top of it.
    headNode.updateWorldMatrix(true, false)
    const composedWorldRotation = new Quaternion()
    headNode.getWorldQuaternion(composedWorldRotation)
    expect(composedWorldRotation.angleTo(headWorldRotation)).toBeCloseTo(0, 5)

    // And that's NOT the same as just setting frame.head as the local
    // rotation directly (the bug this fix addresses).
    expect(headNode.quaternion.angleTo(headWorldRotation)).toBeGreaterThan(0.1)
  })

  it('uses frame.head directly when there is no neck bone to correct against', () => {
    const headNode = new Object3D()
    const vrm = {
      humanoid: { getNormalizedBoneNode: vi.fn((name: string) => (name === 'head' ? headNode : null)) },
      expressionManager: null,
    } as unknown as VRM

    applyFaceFrame(vrm, fakeFrame({ head: [0.1, 0.2, 0.3, 0.9] }))

    expect(headNode.quaternion.toArray()).toEqual([0.1, 0.2, 0.3, 0.9])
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
