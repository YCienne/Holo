// One-off sanity check for generate-test-vrm.mjs's output: loads the GLB
// through the real GLTFLoader + VRMLoaderPlugin pipeline (no browser, just
// Node) and prints what it finds. Not part of the app or its test suite --
// delete this and the .vrm once satisfied, or keep it for next time the
// generator changes.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { VRMLoaderPlugin } from '@pixiv/three-vrm'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const filePath = path.join(__dirname, '..', 'public', 'avatars', 'test.vrm')
const arrayBuffer = readFileSync(filePath).buffer

const loader = new GLTFLoader()
loader.register((parser) => new VRMLoaderPlugin(parser))

loader.parse(
  arrayBuffer,
  '',
  (gltf) => {
    const vrm = gltf.userData.vrm
    if (!vrm) {
      console.error('FAILED: no vrm in userData')
      process.exitCode = 1
      return
    }
    console.log('OK: VRM parsed')
    console.log('humanoid bones found:')
    for (const boneName of [
      'hips', 'spine', 'chest', 'neck', 'head',
      'leftUpperArm', 'leftLowerArm', 'leftHand',
      'rightUpperArm', 'rightLowerArm', 'rightHand',
      'leftUpperLeg', 'leftLowerLeg', 'leftFoot',
      'rightUpperLeg', 'rightLowerLeg', 'rightFoot',
    ]) {
      const node = vrm.humanoid.getNormalizedBoneNode(boneName) ?? vrm.humanoid.getRawBoneNode(boneName)
      console.log(` - ${boneName}: ${node ? 'OK' : 'MISSING'}`)
    }
    console.log('meta:', vrm.meta)
  },
  (error) => {
    console.error('FAILED to parse:', error)
    process.exitCode = 1
  },
)
