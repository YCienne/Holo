import { describe, expect, it, vi } from 'vitest'
import { Quaternion } from 'three'
import type { VRM } from '@pixiv/three-vrm'
import type { Joint, PoseFrame } from '../shared'
import { BODY_SMOOTHING_FACTOR, createBodyDriver } from './bodyDriver'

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
  nose: joint(0, 1.45, 0),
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
    driver.update(vrm, frame({ ...REST_JOINTS, leftWrist: joint(0.45, 1.05, 0) }))

    const lowerArm = boneNodes.get('leftLowerArm')
    expect(lowerArm).toBeDefined()
    const angleAfterOneFrame = lowerArm?.quaternion.angleTo(new Quaternion()) ?? 0
    const fullBendAngle = Math.PI / 2

    expect(angleAfterOneFrame).toBeGreaterThan(0)
    expect(angleAfterOneFrame).toBeCloseTo(fullBendAngle * BODY_SMOOTHING_FACTOR, 2)
    expect(angleAfterOneFrame).toBeLessThan(fullBendAngle)
  })

  it('converges towards the target over repeated frames', () => {
    const driver = createBodyDriver()
    const { vrm, boneNodes } = fakeVrm()
    const bentFrame = frame({ ...REST_JOINTS, leftWrist: joint(0.45, 1.05, 0) })

    for (let i = 0; i < 30; i++) {
      driver.update(vrm, bentFrame)
    }

    const lowerArm = boneNodes.get('leftLowerArm')
    const finalAngle = lowerArm?.quaternion.angleTo(new Quaternion()) ?? 0
    expect(finalAngle).toBeCloseTo(Math.PI / 2, 2)
  })

  it('leaves a bone untouched when its joints are not visible', () => {
    const driver = createBodyDriver()
    const { vrm, boneNodes } = fakeVrm()

    driver.update(vrm, frame({}))

    expect(boneNodes.has('leftUpperArm')).toBe(false)
  })
})
