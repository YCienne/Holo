import { MathUtils, Quaternion } from 'three'
import type { VRM, VRMExpressionPresetName } from '@pixiv/three-vrm'
import type { PoseFrame } from '../shared'
import { blendshapesToExpressions } from './faceExpressions'
import { smoothingAlpha } from './smoothingRate'

// How many times per second the head and each expression close the gap
// to their target (Retargeting rules: smoothing). Kept separate from
// BODY_SMOOTHING_RATE (bodyDriver.ts) since there's no reason the two
// need to move at the same rate. A rate, not a fraction: smoothingAlpha
// turns this into the actual slerp/lerp fraction for however much time
// elapsed this render, so the perceived smoothing doesn't change with
// the render rate.
// Quick for the same reason as BODY_SMOOTHING_RATE.
export const FACE_SMOOTHING_RATE = 40

export interface FaceDriver {
  update(vrm: VRM, frame: PoseFrame, delta: number): void
}

// Drives the parts of a VRM that don't need retargeting: the head bone
// (directly from MediaPipe's head-pose quaternion) and facial expressions
// (from blendshapes, via faceExpressions). Body retargeting is separate
// (see retarget.ts) because it needs the parent-first bone-chain maths
// from the Retargeting rules, not a single quaternion.
//
// tracking/poseFrame.ts leaves frame.face empty when the face landmarker
// doesn't detect a face that frame, rather than fabricating scores --
// docs/protocol.md's "hidden, not guessed" rule for low-visibility joints
// applies here too, so an undetected frame eases the head and every
// expression back toward neutral instead of holding or snapping to a
// fake measurement. That needs to remember each one's current eased
// value between frames, which is why this is a driver (see bodyDriver.ts)
// rather than a stateless function.
export function createFaceDriver(): FaceDriver {
  const headCurrent = new Quaternion()
  const expressionCurrent: Partial<Record<VRMExpressionPresetName, number>> = {}

  return {
    // Call this AFTER bodyDriver.update() for the same frame: the head
    // correction below reads the head bone's parent's live world
    // rotation, which only reflects this frame's pose once bodyDriver
    // has set it.
    update(vrm, frame, delta) {
      const alpha = smoothingAlpha(FACE_SMOOTHING_RATE, delta)
      const faceDetected = Object.keys(frame.face).length > 0

      const headNode = vrm.humanoid.getNormalizedBoneNode('head')
      if (headNode) {
        let headTarget = new Quaternion()
        if (faceDetected) {
          const [x, y, z, w] = frame.head
          const headWorldRotation = new Quaternion(x, y, z, w)

          // frame.head is MediaPipe's head orientation relative to the
          // camera, not relative to head's parent in the VRM humanoid
          // rig -- but that parent already carries its own retargeted
          // rotation from body tracking. Composing headWorldRotation
          // directly as head's LOCAL rotation would double-count the
          // parent's rotation, so convert it into a rotation relative to
          // the parent's current world rotation first. Read the parent
          // from the live (normalized) scene graph rather than assuming
          // it's named 'neck': neck is optional in the VRM humanoid
          // spec, so head's real parent may be chest, upperChest or
          // spine instead.
          const parentNode = headNode.parent
          if (parentNode) {
            parentNode.updateWorldMatrix(true, false)
            const parentWorldRotation = new Quaternion()
            parentNode.getWorldQuaternion(parentWorldRotation)
            headTarget = parentWorldRotation.invert().multiply(headWorldRotation)
          } else {
            headTarget = headWorldRotation
          }
        }
        headCurrent.slerp(headTarget, alpha)
        headNode.quaternion.copy(headCurrent)
      }

      const expressionManager = vrm.expressionManager
      if (expressionManager) {
        // blendshapesToExpressions defaults every expression to 0 when
        // its blendshapes are missing, so an empty frame.face (no
        // detection) already produces an all-neutral target on its own
        // -- no special case needed here.
        const expressionTargets = blendshapesToExpressions(frame.face)
        for (const [name, target] of Object.entries(expressionTargets) as [VRMExpressionPresetName, number][]) {
          const smoothed = MathUtils.lerp(expressionCurrent[name] ?? 0, target, alpha)
          expressionCurrent[name] = smoothed
          expressionManager.setValue(name, smoothed)
        }
      }
    },
  }
}
