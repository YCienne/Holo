import { memo, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import type { VRM } from '@pixiv/three-vrm'
import type { PoseFrame } from '../shared'
import { createBodyDriver } from './bodyDriver'
import { createFaceDriver } from './faceDriver'
import { computeIdleSpineRotation, IDLE_TIMEOUT_MS } from './idleLoop'
import { useVrm } from './useVrm'

// Built from BASE_URL (which Vite always ends with a slash), not a
// hardcoded leading slash, so this still resolves if the app is ever
// served under a path prefix instead of the domain root.
const AVATAR_URL = `${import.meta.env.BASE_URL}avatars/test.vrm`

// Roughly the vertical centre of the test rig (hips at 0.9m, head top
// around 1.6m), so the default camera frames the whole figure instead of
// aiming at the ground (R3F's camera otherwise looks at the world origin).
const AVATAR_CENTER: [number, number, number] = [0, 0.85, 0]

// Module-level so Canvas gets the same object on every render, instead of
// a new camera config to compare each time.
const CAMERA_CONFIG = { position: [0, 0.95, 2.4] as [number, number, number], fov: 35 }

function CameraTarget() {
  const { camera } = useThree()
  useFrame(() => {
    camera.lookAt(...AVATAR_CENTER)
  })
  return null
}

function Avatar({ vrm, getPoseFrame }: { vrm: VRM; getPoseFrame: () => PoseFrame | null }) {
  // Both drivers hold per-bone/per-expression smoothing state, so they
  // must stay the same instance across frames for one VRM (a fresh pair
  // per VRM load).
  const bodyDriver = useMemo(() => createBodyDriver(), [])
  const faceDriver = useMemo(() => createFaceDriver(), [])

  // Tracks when a genuinely NEW frame last arrived (by seq, not just a
  // re-render with the same frame) so we know how long the feed has been
  // silent -- e.g. hologram paused, or Frozen on a weak connection.
  const lastFrameSeqRef = useRef<number | null>(null)
  const lastFrameTimeRef = useRef<number | null>(null)
  const idleElapsedRef = useRef<number>(0)

  // Pose data is applied before vrm.update(delta), which propagates the
  // normalized bone rotations we set to the raw skeleton and advances
  // spring bones / look-at. Body retargeting runs first: faceDriver reads
  // the head bone's parent's live world rotation to compose the head
  // correctly, which only reflects this frame's pose once bodyDriver has
  // set it.
  //
  // The pose is asked for here, not passed as a prop: a prop would re-render this
  // component and its R3F subtree for every frame, only to hand over a
  // value this callback already applies imperatively to Three.js objects.
  useFrame((_state, delta) => {
    const poseFrame = getPoseFrame()
    const now = performance.now()
    if (lastFrameTimeRef.current === null) lastFrameTimeRef.current = now
    if (poseFrame && poseFrame.seq !== lastFrameSeqRef.current) {
      lastFrameSeqRef.current = poseFrame.seq
      lastFrameTimeRef.current = now
    }

    if (poseFrame && now - lastFrameTimeRef.current < IDLE_TIMEOUT_MS) {
      bodyDriver.update(vrm, poseFrame, delta)
      faceDriver.update(vrm, poseFrame, delta)
      idleElapsedRef.current = 0
    } else {
      // No new frames in a while: breathe gently instead of freezing.
      idleElapsedRef.current += delta
      const spineNode = vrm.humanoid.getNormalizedBoneNode('spine')
      spineNode?.quaternion.copy(computeIdleSpineRotation(idleElapsedRef.current))
    }

    vrm.update(delta)
  })
  return <primitive object={vrm.scene} />
}

export interface AvatarSceneProps {
  // Returns the pose to show now; called once per drawn frame. Must keep the
  // same identity between renders (see below).
  getPoseFrame: () => PoseFrame | null
}

// Memoized: getPoseFrame is always the same function, so once the VRM has
// loaded this never needs to re-render in response to new pose data -- only
// Avatar's own useFrame loop needs to see it, by asking every tick.
export const AvatarScene = memo(function AvatarScene({ getPoseFrame }: AvatarSceneProps) {
  const { status, vrm, error } = useVrm(AVATAR_URL)

  return (
    <div className="avatar-scene">
      <p>Avatar status: {status}</p>
      {error && <p className="avatar-scene__error">Avatar error: {error}</p>}
      <Canvas className="avatar-scene__canvas" camera={CAMERA_CONFIG}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[1, 2, 2]} intensity={1} />
        <CameraTarget />
        {vrm && <Avatar vrm={vrm} getPoseFrame={getPoseFrame} />}
      </Canvas>
    </div>
  )
})
