import { Quaternion } from 'three'
import type { VRM } from '@pixiv/three-vrm'
import type { PoseFrame } from '../shared'
import { BONE_HIERARCHY, computeBodyPose } from './retarget'
import type { RetargetBoneName } from './retarget'

// How far each bone slerps toward its target rotation every frame, so the
// avatar doesn't jitter (Retargeting rules: smoothing).
export const BODY_SMOOTHING_FACTOR = 0.3

export interface BodyDriver {
  update(vrm: VRM, frame: PoseFrame): void
}

// Smoothing needs to remember each bone's current LOCAL rotation between
// frames, so it's kept here rather than in retarget.ts. computeBodyPose
// stays a pure function of its arguments (same inputs, same outputs) --
// it's seeded with this driver's previous, already-smoothed world
// rotations, and may write this frame's unsmoothed ones into that same
// map for same-call composition (see computeBodyPose's parameter
// comment); it never reaches for state of its own. The loop below
// overwrites every entry again afterwards with the smoothed rotation
// actually applied, which is what seeds the NEXT call.
export function createBodyDriver(): BodyDriver {
  const current = new Map<RetargetBoneName, Quaternion>()
  // Each bone's actual rendered WORLD rotation, recomputed below every
  // frame for every bone (visible or not) and threaded back into
  // computeBodyPose, so a child always composes against what's really on
  // screen -- not an unsmoothed target, and not a stale value frozen from
  // before the parent moved again.
  const worldRotations: Partial<Record<RetargetBoneName, Quaternion>> = {}

  return {
    update(vrm, frame) {
      const targets = computeBodyPose(frame, worldRotations)

      for (const { bone, parent } of BONE_HIERARCHY) {
        // A bone with no target this frame -- its joints are missing or
        // below the visibility threshold -- eases back to rest rather
        // than holding its last pose: docs/protocol.md says a low-
        // visibility joint is hidden on the receiver, not guessed, and a
        // held last-known pose is still a guess once it's stale.
        const target = targets[bone] ?? new Quaternion()

        let smoothed = current.get(bone)
        if (!smoothed) {
          smoothed = new Quaternion()
          current.set(bone, smoothed)
        }
        smoothed.slerp(target, BODY_SMOOTHING_FACTOR)
        vrm.humanoid.getNormalizedBoneNode(bone)?.quaternion.copy(smoothed)

        // BONE_HIERARCHY is parent-first, so worldRotations[parent] here
        // is already this frame's value.
        const parentWorldRotation = parent ? (worldRotations[parent] ?? new Quaternion()) : new Quaternion()
        worldRotations[bone] = parentWorldRotation.clone().multiply(smoothed)
      }
    },
  }
}
