import { Quaternion } from 'three'
import type { VRM } from '@pixiv/three-vrm'
import type { PoseFrame } from '../shared'
import { computeBodyPose } from './retarget'
import type { RetargetBoneName } from './retarget'

// How far each bone slerps toward its target rotation every frame, so the
// avatar doesn't jitter (Retargeting rules: smoothing).
export const BODY_SMOOTHING_FACTOR = 0.3

export interface BodyDriver {
  update(vrm: VRM, frame: PoseFrame): void
}

// Smoothing needs to remember each bone's current rotation between
// frames, so it's kept here rather than in retarget.ts, which stays a
// pure, stateless function of a single PoseFrame.
export function createBodyDriver(): BodyDriver {
  const current = new Map<RetargetBoneName, Quaternion>()
  // Each bone's last computed WORLD rotation, threaded back into
  // computeBodyPose so a visible child still composes correctly against an
  // invisible parent's real orientation instead of an identity fallback.
  const worldRotations: Partial<Record<RetargetBoneName, Quaternion>> = {}

  return {
    update(vrm, frame) {
      const targets = computeBodyPose(frame, worldRotations)

      for (const [bone, target] of Object.entries(targets) as [RetargetBoneName, Quaternion][]) {
        const boneNode = vrm.humanoid.getNormalizedBoneNode(bone)
        if (!boneNode) continue

        // Starts from identity (the bone's rest rotation) so the very
        // first frame also slerps in rather than snapping to the target.
        let smoothed = current.get(bone)
        if (!smoothed) {
          smoothed = new Quaternion()
          current.set(bone, smoothed)
        }
        smoothed.slerp(target, BODY_SMOOTHING_FACTOR)

        boneNode.quaternion.copy(smoothed)
      }
    },
  }
}
