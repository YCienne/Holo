import { describe, expect, it, vi } from 'vitest'
import { Quaternion, Vector3 } from 'three'
import type { VRM } from '@pixiv/three-vrm'
import type { Joint, PoseFrame } from '../shared'
import { BODY_SMOOTHING_RATE, createBodyDriver } from './bodyDriver'
import { computeAimRotation } from './retarget'
import { smoothingAlpha } from './smoothingRate'

// A fixed, arbitrary per-call delta. The driver computes its actual
// slerp fraction from BODY_SMOOTHING_RATE and this delta (not a bare
// per-frame factor), so tests use the same formula to compute what to
// expect, rather than asserting a snapshot-y rate*time value directly.
const TEST_DELTA = 1 / 60
const ALPHA = smoothingAlpha(BODY_SMOOTHING_RATE, TEST_DELTA)

function joint(x: number, y: number, z: number, visibility = 1): Joint {
  return { x, y, z, visibility }
}

// Rest pose for the bones retarget.ts knows about (see its REST table).
const REST_JOINTS: Record<string, Joint> = {
  leftShoulder: joint(0.15, 1.3, 0),
  rightShoulder: joint(-0.15, 1.3, 0),
  leftElbow: joint(0.45, 1.3, 0),
  rightElbow: joint(-0.45, 1.3, 0),
  leftWrist: joint(0.7, 1.3, 0),
  rightWrist: joint(-0.7, 1.3, 0),
  leftHip: joint(0.1, 0.9, 0),
  rightHip: joint(-0.1, 0.9, 0),
  leftKnee: joint(0.1, 0.5, 0),
  rightKnee: joint(-0.1, 0.5, 0),
  leftAnkle: joint(0.1, 0.08, 0),
  rightAnkle: joint(-0.1, 0.08, 0),
  nose: joint(0, 1.45, 0.1),
}

function frame(joints: Record<string, Joint>): PoseFrame {
  return { seq: 0, t: 0, head: [0, 0, 0, 1], face: {}, joints }
}

function fakeVrm() {
  const boneNodes = new Map<string, { quaternion: Quaternion }>()
  const vrm = {
    humanoid: {
      getNormalizedBoneNode: vi.fn((name: string) => {
        let node = boneNodes.get(name)
        if (!node) {
          node = { quaternion: new Quaternion() }
          boneNodes.set(name, node)
        }
        return node
      }),
    },
  } as unknown as VRM
  return { vrm, boneNodes }
}

describe('createBodyDriver', () => {
  it('moves a bone only part of the way to its target on the first frame (smoothing)', () => {
    const driver = createBodyDriver()
    const { vrm, boneNodes } = fakeVrm()

    // Left arm bends 90 degrees at the elbow (same fixture as retarget.test.ts).
    driver.update(vrm, frame({ ...REST_JOINTS, leftWrist: joint(0.45, 1.05, 0) }), TEST_DELTA)

    const lowerArm = boneNodes.get('leftLowerArm')
    expect(lowerArm).toBeDefined()
    const angleAfterOneFrame = lowerArm?.quaternion.angleTo(new Quaternion()) ?? 0
    const fullBendAngle = Math.PI / 2

    expect(angleAfterOneFrame).toBeGreaterThan(0)
    expect(angleAfterOneFrame).toBeCloseTo(fullBendAngle * ALPHA, 2)
    expect(angleAfterOneFrame).toBeLessThan(fullBendAngle)
  })

  it('converges towards the target over repeated frames', () => {
    const driver = createBodyDriver()
    const { vrm, boneNodes } = fakeVrm()
    const bentFrame = frame({ ...REST_JOINTS, leftWrist: joint(0.45, 1.05, 0) })

    for (let i = 0; i < 30; i++) {
      driver.update(vrm, bentFrame, TEST_DELTA)
    }

    const lowerArm = boneNodes.get('leftLowerArm')
    const finalAngle = lowerArm?.quaternion.angleTo(new Quaternion()) ?? 0
    expect(finalAngle).toBeCloseTo(Math.PI / 2, 2)
  })

  it("composes a visible child against the parent's actual smoothed rotation, not its unsmoothed target", () => {
    const driver = createBodyDriver()
    const { vrm, boneNodes } = fakeVrm()

    // Shoulders (and the elbow, by the same amount) shift in Z: spine gets
    // a clear target rotation, while the arm itself stays unbent relative
    // to the shoulder (its own target rotation is identity).
    const shiftedArm = {
      leftShoulder: joint(0.15, 1.3, 0.3),
      rightShoulder: joint(-0.15, 1.3, 0.3),
      leftElbow: joint(0.45, 1.3, 0.3),
    }

    // Spine's target this frame, independently derived with the same
    // utility retarget.ts uses (hips unmoved, shoulders shifted in Z).
    const spineTarget = computeAimRotation(
      new Vector3(0, 0.9, 0),
      new Vector3(0, 1.3, 0),
      new Vector3(0, 0.9, 0),
      new Vector3(0, 1.3, 0.3),
    )

    // Frame 1: both spine and the arm are visible. Spine slerps 30% of the
    // way to spineTarget. The arm is unbent, so within this same call its
    // target is spineTarget's inverse (composed against spine's fresh,
    // not-yet-smoothed rotation -- correct for same-frame composition);
    // the arm then slerps 30% of the way to THAT.
    driver.update(vrm, frame({ ...REST_JOINTS, ...shiftedArm }), TEST_DELTA)
    const spineAfterFrame1 = new Quaternion().slerp(spineTarget, ALPHA)
    const armAfterFrame1 = new Quaternion().slerp(spineTarget.clone().invert(), ALPHA)
    expect(boneNodes.get('spine')?.quaternion.angleTo(spineAfterFrame1)).toBeCloseTo(0, 4)
    expect(boneNodes.get('leftUpperArm')?.quaternion.angleTo(armAfterFrame1)).toBeCloseTo(0, 4)

    // Frame 2: hips drop below the visibility threshold, so spine's own
    // segment can't be recomputed -- but the arm stays fully visible.
    driver.update(
      vrm,
      frame({
        ...REST_JOINTS,
        ...shiftedArm,
        leftHip: joint(0.1, 0.9, 0, 0.1),
        rightHip: joint(-0.1, 0.9, 0, 0.1),
      }),
      TEST_DELTA,
    )

    // Spine itself eases one more step toward rest this frame (it has no
    // target now). The arm's new target is the inverse of THAT -- spine's
    // actual rendered rotation as of the end of THIS frame, not frame 1's
    // -- otherwise the arm would compose against a parent rotation one
    // easing step stale.
    const spineAfterFrame2 = spineAfterFrame1.clone().slerp(new Quaternion(), ALPHA)
    const expectedArmAfterFrame2 = armAfterFrame1.clone().slerp(spineAfterFrame2.clone().invert(), ALPHA)
    const armAfterFrame2 = boneNodes.get('leftUpperArm')?.quaternion

    expect(armAfterFrame2?.angleTo(expectedArmAfterFrame2)).toBeCloseTo(0, 4)
  })

  it('eases a bone back toward rest, rather than holding its pose, once its joints are no longer visible', () => {
    const driver = createBodyDriver()
    const { vrm, boneNodes } = fakeVrm()

    // Bend the elbow fully, over many frames.
    const bentFrame = frame({ ...REST_JOINTS, leftWrist: joint(0.45, 1.05, 0) })
    for (let i = 0; i < 30; i++) {
      driver.update(vrm, bentFrame, TEST_DELTA)
    }
    const lowerArm = boneNodes.get('leftLowerArm')
    const bentAngle = lowerArm?.quaternion.angleTo(new Quaternion()) ?? 0
    expect(bentAngle).toBeCloseTo(Math.PI / 2, 2)

    // The wrist (and so the lower arm's own segment) drops below the
    // visibility threshold; the elbow and shoulder stay visible.
    driver.update(vrm, frame({ ...REST_JOINTS, leftWrist: joint(0.45, 1.05, 0, 0.1) }), TEST_DELTA)

    const angleAfterOneStep = lowerArm?.quaternion.angleTo(new Quaternion()) ?? 0
    expect(angleAfterOneStep).toBeLessThan(bentAngle) // moved back towards rest...
    expect(angleAfterOneStep).toBeGreaterThan(0) // ...gradually, not snapped instantly
  })

  it('eases a never-visible bone to rest, rather than leaving it untouched', () => {
    const driver = createBodyDriver()
    const { vrm, boneNodes } = fakeVrm()

    // Seed the bone with a non-identity rotation first: a lazily-created
    // mock node would otherwise start at identity anyway, making "ends
    // up at rest" true whether or not the driver ever actually touches
    // a bone with no target this frame.
    boneNodes.set('leftUpperArm', { quaternion: new Quaternion().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2) })

    for (let i = 0; i < 30; i++) {
      driver.update(vrm, frame({}), TEST_DELTA)
    }

    const leftUpperArm = boneNodes.get('leftUpperArm')
    expect(leftUpperArm).toBeDefined()
    expect(leftUpperArm?.quaternion.angleTo(new Quaternion())).toBeCloseTo(0, 2)
  })
})
