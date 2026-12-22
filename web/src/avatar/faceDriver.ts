import { Quaternion } from 'three'
import type { VRM } from '@pixiv/three-vrm'
import type { PoseFrame } from '../shared'
import { blendshapesToExpressions } from './faceExpressions'

// Drives the parts of a VRM that don't need retargeting: the head bone
// (directly from MediaPipe's head-pose quaternion) and facial expressions
// (from blendshapes, via faceExpressions). Body retargeting is separate
// (see retarget.ts) because it needs the parent-first bone-chain maths
// from the Retargeting rules, not a single quaternion.
//
// Call this AFTER bodyDriver.update() for the same frame: the correction
// below reads the head bone's parent's live world rotation, which only
// reflects this frame's pose once bodyDriver has set it.
export function applyFaceFrame(vrm: VRM, frame: PoseFrame): void {
  const headNode = vrm.humanoid.getNormalizedBoneNode('head')
  if (headNode) {
    const [x, y, z, w] = frame.head
    const headWorldRotation = new Quaternion(x, y, z, w)

    // frame.head is MediaPipe's head orientation relative to the camera,
    // not relative to head's parent in the VRM humanoid rig -- but that
    // parent already carries its own retargeted rotation from body
    // tracking. Composing headWorldRotation directly as head's LOCAL
    // rotation would double-count the parent's rotation, so convert it
    // into a rotation relative to the parent's current world rotation
    // first. Read the parent from the live (normalized) scene graph
    // rather than assuming it's named 'neck': neck is optional in the VRM
    // humanoid spec, so head's real parent may be chest, upperChest or
    // spine instead. Falls back to using the orientation directly when
    // head has no parent bone at all.
    const parentNode = headNode.parent
    if (parentNode) {
      parentNode.updateWorldMatrix(true, false)
      const parentWorldRotation = new Quaternion()
      parentNode.getWorldQuaternion(parentWorldRotation)
      headNode.quaternion.copy(parentWorldRotation.invert().multiply(headWorldRotation))
    } else {
      headNode.quaternion.copy(headWorldRotation)
    }
  }

  const expressionManager = vrm.expressionManager
  if (expressionManager) {
    const expressions = blendshapesToExpressions(frame.face)
    for (const [name, weight] of Object.entries(expressions)) {
      expressionManager.setValue(name, weight)
    }
  }
}
