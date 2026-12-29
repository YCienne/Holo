import { Quaternion } from 'three'
import type { VRM } from '@pixiv/three-vrm'
import type { PoseFrame } from '../shared'
import { BONE_HIERARCHY, computeBodyPose } from './retarget'
import type { RetargetBoneName } from './retarget'
import { smoothingAlpha } from './smoothingRate'

// How many times per second a bone's smoothed rotation closes the gap to
// its target, so the avatar doesn't jitter (Retargeting rules: smoothing).
// A rate, not a fraction: smoothingAlpha turns this into the actual
// slerp fraction for however much time elapsed this render, so the
// perceived smoothing doesn't change with the render rate.
//
// Received frames are already blended (sync/createFramePlayback.ts), so this
// only has to take out tracking jitter. It is quick to keep the delay it
// adds, about 1000 / rate ms, small.
export const BODY_SMOOTHING_RATE = 40

export interface BodyDriver {
  update(vrm: VRM, frame: PoseFrame, delta: number): void
}

// Smoothing needs to remember each bone's current LOCAL rotation between
// frames, so it's kept here rather than in retarget.ts. computeBodyPose
// stays a pure function of its arguments (same inputs, same outputs) --
// it's seeded with this driver's previous, already-smoothed world
// rotations, and may write this frame's unsmoothed ones into that same
// map for same-call composition (see computeBodyPose's parameter
// comment); it never reaches for state of its own.
//
// update() calls it twice: once to ease any now-invisible bone back
// toward rest (updating worldRotations for them), and again to compute
// the still-visible bones' targets against those now-current ancestor
// rotations, so a visible child never composes against a parent value
// that's one easing step behind. Each call's loop overwrites
// worldRotations again afterwards with the smoothed rotation actually
// applied, which is what seeds the NEXT frame's first call.
export function createBodyDriver(): BodyDriver {
  const current = new Map<RetargetBoneName, Quaternion>()
  // Each bone's actual rendered WORLD rotation, recomputed below every
  // frame for every bone (visible or not) and threaded back into
  // computeBodyPose, so a child always composes against what's really on
  // screen -- not an unsmoothed target, and not a stale value frozen from
  // before the parent moved again.
  const worldRotations: Partial<Record<RetargetBoneName, Quaternion>> = {}

  // Eases one bone's smoothed rotation toward target, applies it to the
  // VRM, and records its resulting world rotation (BONE_HIERARCHY is
  // parent-first, so worldRotations[parent] here is already this frame's
  // value).
  function easeAndApply(vrm: VRM, bone: RetargetBoneName, parent: RetargetBoneName | null, target: Quaternion, alpha: number) {
    let smoothed = current.get(bone)
    if (!smoothed) {
      smoothed = new Quaternion()
      current.set(bone, smoothed)
    }
    smoothed.slerp(target, alpha)
    vrm.humanoid.getNormalizedBoneNode(bone)?.quaternion.copy(smoothed)

    const parentWorldRotation = parent ? (worldRotations[parent] ?? new Quaternion()) : new Quaternion()
    worldRotations[bone] = parentWorldRotation.clone().multiply(smoothed)
  }

  return {
    update(vrm, frame, delta) {
      const alpha = smoothingAlpha(BODY_SMOOTHING_RATE, delta)

      // First pass: ease every bone with no target this frame (its
      // joints are missing or below the visibility threshold) back
      // toward rest -- docs/protocol.md says a low-visibility joint is
      // hidden on the receiver, not guessed, and a held last-known pose
      // is still a guess once it's stale. This doesn't depend on
      // anything computed this frame, so it can run against last
      // frame's worldRotations.
      const firstPassTargets = computeBodyPose(frame, worldRotations)
      for (const { bone, parent } of BONE_HIERARCHY) {
        if (!firstPassTargets[bone]) {
          easeAndApply(vrm, bone, parent, new Quaternion(), alpha)
        }
      }

      // Second pass: recompute targets for the still-visible bones now
      // that any invisible ancestor's worldRotations reflect THIS
      // frame's easing step rather than last frame's -- otherwise a
      // visible child would compose against a parent rotation that's
      // one easing step stale.
      const secondPassTargets = computeBodyPose(frame, worldRotations)
      for (const { bone, parent } of BONE_HIERARCHY) {
        const target = secondPassTargets[bone]
        if (target) {
          easeAndApply(vrm, bone, parent, target, alpha)
        }
      }
    },
  }
}
