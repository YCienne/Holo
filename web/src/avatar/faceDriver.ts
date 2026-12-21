import type { VRM } from '@pixiv/three-vrm'
import type { PoseFrame } from '../shared'
import { blendshapesToExpressions } from './faceExpressions'

// Drives the parts of a VRM that don't need retargeting: the head bone
// (directly from MediaPipe's head-pose quaternion) and facial expressions
// (from blendshapes, via faceExpressions). Body retargeting is separate
// (see retarget.ts) because it needs the parent-first bone-chain maths
// from the Retargeting rules, not a single quaternion.
export function applyFaceFrame(vrm: VRM, frame: PoseFrame): void {
  const headNode = vrm.humanoid.getNormalizedBoneNode('head')
  if (headNode) {
    const [x, y, z, w] = frame.head
    headNode.quaternion.set(x, y, z, w)
  }

  const expressionManager = vrm.expressionManager
  if (expressionManager) {
    const expressions = blendshapesToExpressions(frame.face)
    for (const [name, weight] of Object.entries(expressions)) {
      expressionManager.setValue(name, weight)
    }
  }
}
