import { describe, expect, it, vi } from 'vitest'
import { Object3D, Quaternion } from 'three'
import type { VRM } from '@pixiv/three-vrm'
import type { PoseFrame } from '../shared'
import { createFaceDriver, FACE_SMOOTHING_RATE } from './faceDriver'
import { smoothingAlpha } from './smoothingRate'

// A fixed, arbitrary per-call delta. The driver computes its actual
// slerp/lerp fraction from FACE_SMOOTHING_RATE and this delta (not a
// bare per-frame factor), so tests use the same formula to compute what
// to expect, rather than asserting a snapshot-y rate*time value directly.
const TEST_DELTA = 1 / 60
const ALPHA = smoothingAlpha(FACE_SMOOTHING_RATE, TEST_DELTA)

// face defaults to non-empty (detected) since that's what most tests here
// exercise; tests for the no-detection case override it back to {}.
function fakeFrame(overrides: Partial<PoseFrame> = {}): PoseFrame {
  return { seq: 0, t: 0, head: [0, 0, 0, 1], face: { jawOpen: 0 }, joints: {}, ...overrides }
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

describe('createFaceDriver', () => {
  it("eases the head bone's local rotation towards its actual parent, not frame.head directly", () => {
    // The parent already carries a 90-degree rotation from body retargeting.
    const parentLocalRotation = new Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
    const { vrm, headNode } = fakeVrmWithParentAndHead(parentLocalRotation)
    const headWorldRotation = new Quaternion(0.1, 0.2, 0.3, 0.9).normalize()
    const driver = createFaceDriver()
    const headFrame = fakeFrame({ head: [headWorldRotation.x, headWorldRotation.y, headWorldRotation.z, headWorldRotation.w] })

    for (let i = 0; i < 30; i++) {
      driver.update(vrm, headFrame, TEST_DELTA)
    }

    // Composed with its parent, the head bone should converge to the
    // tracked ABSOLUTE orientation -- not the parent's rotation applied
    // on top of it.
    headNode.updateWorldMatrix(true, false)
    const composedWorldRotation = new Quaternion()
    headNode.getWorldQuaternion(composedWorldRotation)
    expect(composedWorldRotation.angleTo(headWorldRotation)).toBeCloseTo(0, 2)

    // And that's NOT the same as just setting frame.head as the local
    // rotation directly (the bug this fix addresses).
    expect(headNode.quaternion.angleTo(headWorldRotation)).toBeGreaterThan(0.1)
  })

  it('moves the head only part of the way to its target on the first frame (smoothing)', () => {
    const { vrm, headNode } = fakeVrmWithParentAndHead(new Quaternion())
    const headWorldRotation = new Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
    const driver = createFaceDriver()

    driver.update(vrm, fakeFrame({ head: [headWorldRotation.x, headWorldRotation.y, headWorldRotation.z, headWorldRotation.w] }), TEST_DELTA)

    const angleAfterOneFrame = headNode.quaternion.angleTo(new Quaternion())
    expect(angleAfterOneFrame).toBeGreaterThan(0)
    expect(angleAfterOneFrame).toBeLessThan(Math.PI / 2) // not snapped straight to the full target...
    expect(angleAfterOneFrame).toBeCloseTo((Math.PI / 2) * ALPHA, 2) // ...eased by exactly the configured rate/delta
  })

  it("corrects against head's real parent even when it isn't named 'neck' (neck is optional in the VRM spec)", () => {
    const parentLocalRotation = new Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
    const { vrm, headNode } = fakeVrmWithParentAndHead(parentLocalRotation, 'chest')
    const headWorldRotation = new Quaternion(0.1, 0.2, 0.3, 0.9).normalize()
    const driver = createFaceDriver()
    const headFrame = fakeFrame({ head: [headWorldRotation.x, headWorldRotation.y, headWorldRotation.z, headWorldRotation.w] })

    for (let i = 0; i < 30; i++) {
      driver.update(vrm, headFrame, TEST_DELTA)
    }

    headNode.updateWorldMatrix(true, false)
    const composedWorldRotation = new Quaternion()
    headNode.getWorldQuaternion(composedWorldRotation)
    expect(composedWorldRotation.angleTo(headWorldRotation)).toBeCloseTo(0, 2)
  })

  it('uses frame.head directly when the head bone has no parent to correct against', () => {
    const headNode = new Object3D()
    const vrm = {
      humanoid: { getNormalizedBoneNode: vi.fn((name: string) => (name === 'head' ? headNode : null)) },
      expressionManager: null,
    } as unknown as VRM
    const driver = createFaceDriver()
    const headWorldRotation = new Quaternion(0.1, 0.2, 0.3, 0.9).normalize()

    for (let i = 0; i < 30; i++) {
      driver.update(vrm, fakeFrame({ head: [headWorldRotation.x, headWorldRotation.y, headWorldRotation.z, headWorldRotation.w] }), TEST_DELTA)
    }

    expect(headNode.quaternion.angleTo(headWorldRotation)).toBeCloseTo(0, 2)
  })

  it('eases the head back toward neutral once the face is no longer detected', () => {
    const { vrm, headNode } = fakeVrmWithParentAndHead(new Quaternion())
    const headWorldRotation = new Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2)
    const driver = createFaceDriver()
    const headFrame = fakeFrame({
      head: [headWorldRotation.x, headWorldRotation.y, headWorldRotation.z, headWorldRotation.w],
      face: { jawOpen: 0.4 },
    })

    for (let i = 0; i < 30; i++) {
      driver.update(vrm, headFrame, TEST_DELTA)
    }
    const bentAngle = headNode.quaternion.angleTo(new Quaternion())
    expect(bentAngle).toBeCloseTo(Math.PI / 2, 2)

    // The face landmarker misses a detection: no blendshapes, and head
    // falls back to the identity placeholder (tracking/poseFrame.ts).
    driver.update(vrm, fakeFrame({ head: [0, 0, 0, 1], face: {} }), TEST_DELTA)

    const angleAfterOneStep = headNode.quaternion.angleTo(new Quaternion())
    expect(angleAfterOneStep).toBeLessThan(bentAngle) // eases back towards neutral...
    expect(angleAfterOneStep).toBeGreaterThan(0) // ...gradually, not snapped instantly
  })

  it('does nothing to the head when the humanoid has no head bone', () => {
    const vrm = {
      humanoid: { getNormalizedBoneNode: vi.fn().mockReturnValue(null) },
      expressionManager: null,
    } as unknown as VRM
    const driver = createFaceDriver()

    expect(() => {
      driver.update(vrm, fakeFrame(), TEST_DELTA)
    }).not.toThrow()
  })

  it('eases mapped blendshapes toward their target over repeated frames', () => {
    const setValue = vi.fn()
    const vrm = {
      humanoid: { getNormalizedBoneNode: vi.fn().mockReturnValue(null) },
      expressionManager: { setValue },
    } as unknown as VRM
    const driver = createFaceDriver()

    driver.update(vrm, fakeFrame({ face: { jawOpen: 0.5 } }), TEST_DELTA)
    const firstAaCall = setValue.mock.calls.find(([name]) => name === 'aa')
    expect(firstAaCall?.[1]).toBeGreaterThan(0) // not snapped straight to the target...
    expect(firstAaCall?.[1]).toBeLessThan(0.5)

    for (let i = 0; i < 29; i++) {
      driver.update(vrm, fakeFrame({ face: { jawOpen: 0.5 } }), TEST_DELTA)
    }

    const lastAaCall = setValue.mock.calls.filter(([name]) => name === 'aa').at(-1)
    expect(lastAaCall?.[1]).toBeCloseTo(0.5, 2) // ...converges to it over repeated frames
  })

  it('eases expressions back toward neutral once the face is no longer detected', () => {
    const setValue = vi.fn()
    const vrm = {
      humanoid: { getNormalizedBoneNode: vi.fn().mockReturnValue(null) },
      expressionManager: { setValue },
    } as unknown as VRM
    const driver = createFaceDriver()

    for (let i = 0; i < 30; i++) {
      driver.update(vrm, fakeFrame({ face: { jawOpen: 0.5 } }), TEST_DELTA)
    }
    setValue.mockClear()

    // The face landmarker misses a detection: frame.face comes back empty.
    driver.update(vrm, fakeFrame({ face: {} }), TEST_DELTA)

    const aaCall = setValue.mock.calls.find(([name]) => name === 'aa')
    expect(aaCall?.[1]).toBeLessThan(0.5) // eases back towards neutral...
    expect(aaCall?.[1]).toBeGreaterThan(0) // ...gradually, not snapped instantly
  })

  it('does nothing to expressions when the VRM has no expression manager', () => {
    const vrm = {
      humanoid: { getNormalizedBoneNode: vi.fn().mockReturnValue(null) },
      expressionManager: null,
    } as unknown as VRM
    const driver = createFaceDriver()

    expect(() => {
      driver.update(vrm, fakeFrame({ face: { jawOpen: 0.5 } }), TEST_DELTA)
    }).not.toThrow()
  })
})
