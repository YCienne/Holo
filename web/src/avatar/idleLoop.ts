import { Quaternion, Vector3 } from 'three'

// How long without a new frame before the avatar switches to idle
// breathing instead of freezing in its last pose (behaviour target: "the
// avatar plays a gentle idle breathing loop instead of freezing").
export const IDLE_TIMEOUT_MS = 1000

const BREATH_CYCLE_SECONDS = 4
const BREATH_AMPLITUDE_RADIANS = 0.02
const FORWARD_AXIS = new Vector3(1, 0, 0)

// A gentle, slow forward/back rotation of the spine, like a calm breath.
export function computeIdleSpineRotation(elapsedSeconds: number): Quaternion {
  const angle = Math.sin((elapsedSeconds / BREATH_CYCLE_SECONDS) * Math.PI * 2) * BREATH_AMPLITUDE_RADIANS
  return new Quaternion().setFromAxisAngle(FORWARD_AXIS, angle)
}
