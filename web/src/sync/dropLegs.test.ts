import { describe, expect, it } from 'vitest'
import { JOINT_NAMES } from '../shared'
import type { PoseFrame } from '../shared'
import { dropLegs } from './dropLegs'

describe('dropLegs', () => {
  it('removes only the knees and ankles, and leaves the original frame alone', () => {
    const joints = Object.fromEntries(JOINT_NAMES.map((name) => [name, { x: 0, y: 0, z: 0, visibility: 1 }]))
    const frame: PoseFrame = { seq: 4, t: 100, head: [0, 0, 0, 1], face: { jawOpen: 0.5 }, joints }

    const reduced = dropLegs(frame)

    const legs = ['leftKnee', 'rightKnee', 'leftAnkle', 'rightAnkle']
    expect(Object.keys(reduced.joints)).toEqual(JOINT_NAMES.filter((name) => !legs.includes(name)))
    expect(reduced).toMatchObject({ seq: 4, t: 100, head: [0, 0, 0, 1], face: { jawOpen: 0.5 } })
    expect(Object.keys(frame.joints)).toHaveLength(JOINT_NAMES.length)
  })
})
