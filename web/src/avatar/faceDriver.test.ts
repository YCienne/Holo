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
// parentBoneName simulates which humanoid bone is actually head's parent in
// the normalized skeleton -- neck is optional in the VRM spec, so it can be
// chest, upperChest or spine instead.
function fakeVrmWithParentAndHead(parentLocalRotation: Quaternion, parentBoneName = 'neck') {
  const parentNode = new Object3D()
  parentNode.quaternion.copy(parentLocalRotation)
  const headNode = new Object3D()
  parentNode.add(headNode)

  const nodes: Record<string, Object3D> = { [parentBoneName]: parentNode, head: headNode }
  const vrm = {
    humanoid: { getNormalizedBoneNode: vi.fn((name: string) => nodes[name] ?? null) },
    expressionManager: null,
  } as unknown as VRM
  return { vrm, parentNode, headNode }
}

describe('applyFaceFrame', () => {
  it("sets the head bone's local rotation relative to its actual parent, not frame.head directly", () => {
    // The parent already carries a 90-degree rotation from body retargeting.
    const parentLocalRotation = new Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
    const { vrm, headNode } = fakeVrmWithParentAndHead(parentLocalRotation)
    const headWorldRotation = new Quaternion(0.1, 0.2, 0.3, 0.9).normalize()

    applyFaceFrame(vrm, fakeFrame({ head: [headWorldRotation.x, headWorldRotation.y, headWorldRotation.z, headWorldRotation.w] }))

    // Composed with its parent, the head bone should end up at the
    // tracked ABSOLUTE orientation -- not the parent's rotation applied
    // on top of it.
    headNode.updateWorldMatrix(true, false)
    const composedWorldRotation = new Quaternion()
    headNode.getWorldQuaternion(composedWorldRotation)
    expect(composedWorldRotation.angleTo(headWorldRotation)).toBeCloseTo(0, 5)

    // And that's NOT the same as just setting frame.head as the local
    // rotation directly (the bug this fix addresses).
    expect(headNode.quaternion.angleTo(headWorldRotation)).toBeGreaterThan(0.1)
  })

  it("corrects against head's real parent even when it isn't named 'neck' (neck is optional in the VRM spec)", () => {
    const parentLocalRotation = new Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
    const { vrm, headNode } = fakeVrmWithParentAndHead(parentLocalRotation, 'chest')
    const headWorldRotation = new Quaternion(0.1, 0.2, 0.3, 0.9).normalize()

    applyFaceFrame(vrm, fakeFrame({ head: [headWorldRotation.x, headWorldRotation.y, headWorldRotation.z, headWorldRotation.w] }))

    headNode.updateWorldMatrix(true, false)
    const composedWorldRotation = new Quaternion()
    headNode.getWorldQuaternion(composedWorldRotation)
    expect(composedWorldRotation.angleTo(headWorldRotation)).toBeCloseTo(0, 5)
  })

  it('uses frame.head directly when the head bone has no parent to correct against', () => {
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
