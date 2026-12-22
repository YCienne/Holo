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
// below reads neck's live world rotation, which only reflects this
// frame's pose once bodyDriver has set it.
export function applyFaceFrame(vrm: VRM, frame: PoseFrame): void {
  const headNode = vrm.humanoid.getNormalizedBoneNode('head')
  if (headNode) {
    const [x, y, z, w] = frame.head
    const headWorldRotation = new Quaternion(x, y, z, w)

    // frame.head is MediaPipe's head orientation relative to the camera,
    // not relative to neck -- but neck already carries its own retargeted
    // rotation from body tracking. Composing headWorldRotation directly
    // as head's LOCAL rotation would double-count neck's rotation, so
    // convert it into a rotation relative to neck's current world
    // rotation first. Falls back to using it directly when there's no
    // neck bone to correct against.
    const neckNode = vrm.humanoid.getNormalizedBoneNode('neck')
    if (neckNode) {
      neckNode.updateWorldMatrix(true, false)
      const neckWorldRotation = new Quaternion()
      neckNode.getWorldQuaternion(neckWorldRotation)
      headNode.quaternion.copy(neckWorldRotation.invert().multiply(headWorldRotation))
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
