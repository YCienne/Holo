// Generates web/public/avatars/test.vrm: a minimal, valid VRM 1.0 humanoid
// avatar made entirely of code-generated box geometry, in a T-pose. This
// exists purely to avoid the licensing ambiguity around third-party sample
// VRM files (see public/avatars/README.md) -- it is not meant to look like
// a real character, just to give the avatar module a real, correctly
// rigged VRM to load and (later) retarget onto.
//
// Run with: node scripts/generate-test-vrm.mjs
//
// Hand-builds the glTF 2.0 JSON + binary buffer and the VRMC_vrm 1.0
// extension directly, rather than going through a 3D authoring tool, so
// there is a transparent, reviewable record of exactly what the file
// contains. Schema reference: https://vrm.dev/en/vrm1/ (VRMC_vrm.schema.json,
// VRMC_vrm.humanoid.schema.json, VRMC_vrm.meta.schema.json).

import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUTPUT_PATH = path.join(__dirname, '..', 'public', 'avatars', 'test.vrm')

// ---- Humanoid rig: T-pose world positions (metres) and a box per bone ----
// World positions are bone *joint* locations; `box` is the visual segment
// attached to that bone, given as a world-space center and size so its
// vertices can be authored directly in bind-pose (world) space (see the
// skinning note below).
const BONES = [
  { name: 'hips', parent: null, pos: [0, 0.9, 0], box: { center: [0, 0.9, 0], size: [0.24, 0.14, 0.16] } },
  { name: 'spine', parent: 'hips', pos: [0, 1.0, 0], box: { center: [0, 0.95, 0], size: [0.22, 0.12, 0.13] } },
  { name: 'chest', parent: 'spine', pos: [0, 1.15, 0], box: { center: [0, 1.075, 0], size: [0.26, 0.17, 0.15] } },
  { name: 'neck', parent: 'chest', pos: [0, 1.35, 0], box: { center: [0, 1.25, 0], size: [0.09, 0.2, 0.09] } },
  { name: 'head', parent: 'neck', pos: [0, 1.45, 0], box: { center: [0, 1.46, 0], size: [0.2, 0.22, 0.2] } },
  {
    name: 'leftUpperArm',
    parent: 'chest',
    pos: [0.15, 1.3, 0],
    box: { center: [0.3, 1.3, 0], size: [0.3, 0.08, 0.08] },
  },
  {
    name: 'leftLowerArm',
    parent: 'leftUpperArm',
    pos: [0.45, 1.3, 0],
    box: { center: [0.575, 1.3, 0], size: [0.25, 0.07, 0.07] },
  },
  {
    name: 'leftHand',
    parent: 'leftLowerArm',
    pos: [0.7, 1.3, 0],
    box: { center: [0.76, 1.3, 0], size: [0.12, 0.05, 0.08] },
  },
  {
    name: 'rightUpperArm',
    parent: 'chest',
    pos: [-0.15, 1.3, 0],
    box: { center: [-0.3, 1.3, 0], size: [0.3, 0.08, 0.08] },
  },
  {
    name: 'rightLowerArm',
    parent: 'rightUpperArm',
    pos: [-0.45, 1.3, 0],
    box: { center: [-0.575, 1.3, 0], size: [0.25, 0.07, 0.07] },
  },
  {
    name: 'rightHand',
    parent: 'rightLowerArm',
    pos: [-0.7, 1.3, 0],
    box: { center: [-0.76, 1.3, 0], size: [0.12, 0.05, 0.08] },
  },
  {
    name: 'leftUpperLeg',
    parent: 'hips',
    pos: [0.1, 0.9, 0],
    box: { center: [0.1, 0.7, 0], size: [0.12, 0.4, 0.12] },
  },
  {
    name: 'leftLowerLeg',
    parent: 'leftUpperLeg',
    pos: [0.1, 0.5, 0],
    box: { center: [0.1, 0.29, 0], size: [0.1, 0.42, 0.1] },
  },
  {
    name: 'leftFoot',
    parent: 'leftLowerLeg',
    pos: [0.1, 0.08, 0],
    box: { center: [0.1, 0.04, 0.09], size: [0.09, 0.06, 0.18] },
  },
  {
    name: 'rightUpperLeg',
    parent: 'hips',
    pos: [-0.1, 0.9, 0],
    box: { center: [-0.1, 0.7, 0], size: [0.12, 0.4, 0.12] },
  },
  {
    name: 'rightLowerLeg',
    parent: 'rightUpperLeg',
    pos: [-0.1, 0.5, 0],
    box: { center: [-0.1, 0.29, 0], size: [0.1, 0.42, 0.1] },
  },
  {
    name: 'rightFoot',
    parent: 'rightLowerLeg',
    pos: [-0.1, 0.08, 0],
    box: { center: [-0.1, 0.04, 0.09], size: [0.09, 0.06, 0.18] },
  },
]

// ---- Box geometry: 24 vertices (4 per face) so each face gets a flat,
// correctly-oriented normal. Vertex positions are authored directly in
// world/bind-pose space -- see the skinning note below for why that is
// correct here.
function buildBox(center, size, boneIndex) {
  const [cx, cy, cz] = center
  const [hx, hy, hz] = size.map((s) => s / 2)

  const corner = (sx, sy, sz) => [cx + sx * hx, cy + sy * hy, cz + sz * hz]

  // Each face: [normal, 4 corners in CCW order as seen from outside].
  const faces = [
    [[1, 0, 0], [corner(1, -1, -1), corner(1, -1, 1), corner(1, 1, 1), corner(1, 1, -1)]],
    [[-1, 0, 0], [corner(-1, -1, 1), corner(-1, -1, -1), corner(-1, 1, -1), corner(-1, 1, 1)]],
    [[0, 1, 0], [corner(-1, 1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(-1, 1, 1)]],
    [[0, -1, 0], [corner(-1, -1, 1), corner(1, -1, 1), corner(1, -1, -1), corner(-1, -1, -1)]],
    [[0, 0, 1], [corner(-1, -1, 1), corner(1, -1, 1), corner(1, 1, 1), corner(-1, 1, 1)]],
    [[0, 0, -1], [corner(1, -1, -1), corner(-1, -1, -1), corner(-1, 1, -1), corner(1, 1, -1)]],
  ]

  const positions = []
  const normals = []
  const joints = []
  const weights = []
  const indices = []

  for (const [normal, corners] of faces) {
    const base = positions.length / 3
    for (const point of corners) {
      positions.push(...point)
      normals.push(...normal)
      joints.push(boneIndex, 0, 0, 0)
      weights.push(1, 0, 0, 0)
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  return { positions, normals, joints, weights, indices }
}

// ---- Assemble the combined mesh across all bone boxes ----
const positions = []
const normals = []
const joints = []
const weights = []
const indices = []

BONES.forEach((bone, boneIndex) => {
  const box = buildBox(bone.box.center, bone.box.size, boneIndex)
  const indexOffset = positions.length / 3
  positions.push(...box.positions)
  normals.push(...box.normals)
  joints.push(...box.joints)
  weights.push(...box.weights)
  indices.push(...box.indices.map((i) => i + indexOffset))
})

const positionMin = [0, 1, 2].map((axis) => Math.min(...positions.filter((_, i) => i % 3 === axis)))
const positionMax = [0, 1, 2].map((axis) => Math.max(...positions.filter((_, i) => i % 3 === axis)))

// ---- Skin: bind-pose bones here are pure translations (no rotation), so
// each inverse bind matrix is just the negated translation. Mesh vertices
// are authored in world/bind space above, so at bind pose
// jointGlobalTransform * inverseBindMatrix * vertex == vertex, and the
// mesh renders exactly as authored until a joint is rotated later.
const inverseBindMatrices = []
for (const bone of BONES) {
  const [x, y, z] = bone.pos
  // Column-major 4x4, identity rotation/scale, translation = -pos.
  // prettier-ignore
  inverseBindMatrices.push(
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    -x, -y, -z, 1,
  )
}

// ---- Binary buffer: one bufferView per attribute, each padded to a
// 4-byte boundary so FLOAT/UNSIGNED_INT accessors stay aligned.
function pad4(buffer) {
  const remainder = buffer.length % 4
  if (remainder === 0) return buffer
  return Buffer.concat([buffer, Buffer.alloc(4 - remainder)])
}

function section(buffer) {
  const byteOffset = binaryChunks.reduce((sum, b) => sum + b.length, 0)
  const padded = pad4(buffer)
  binaryChunks.push(padded)
  return byteOffset
}

const binaryChunks = []

const positionBuffer = Buffer.from(new Float32Array(positions).buffer)
const positionByteOffset = section(positionBuffer)

const normalBuffer = Buffer.from(new Float32Array(normals).buffer)
const normalByteOffset = section(normalBuffer)

const jointsBuffer = Buffer.from(new Uint8Array(joints).buffer)
const jointsByteOffset = section(jointsBuffer)

const weightsBuffer = Buffer.from(new Float32Array(weights).buffer)
const weightsByteOffset = section(weightsBuffer)

const indicesBuffer = Buffer.from(new Uint16Array(indices).buffer)
const indicesByteOffset = section(indicesBuffer)

const inverseBindMatricesBuffer = Buffer.from(new Float32Array(inverseBindMatrices).buffer)
const inverseBindMatricesByteOffset = section(inverseBindMatricesBuffer)

const binaryBuffer = Buffer.concat(binaryChunks)

// ---- glTF JSON ----
const vertexCount = positions.length / 3

const boneNodeCount = BONES.length
const meshNodeIndex = boneNodeCount

const nodes = BONES.map((bone, index) => {
  const parentIndex = bone.parent ? BONES.findIndex((b) => b.name === bone.parent) : -1
  const parentPos = parentIndex >= 0 ? BONES[parentIndex].pos : [0, 0, 0]
  const translation = bone.pos.map((value, axis) => value - parentPos[axis])
  const children = BONES.map((b, i) => (b.parent === bone.name ? i : -1)).filter((i) => i >= 0)
  const node = { name: bone.name, translation }
  if (children.length > 0) node.children = children
  return node
})
nodes.push({ name: 'TestAvatarMesh', mesh: 0, skin: 0 })

const rootBoneIndex = BONES.findIndex((b) => b.parent === null)

const gltf = {
  asset: { version: '2.0', generator: 'Holo generate-test-vrm.mjs (hand-rolled, no external model)' },
  extensionsUsed: ['VRMC_vrm'],
  scene: 0,
  scenes: [{ nodes: [rootBoneIndex, meshNodeIndex] }],
  nodes,
  meshes: [
    {
      name: 'TestAvatarMesh',
      primitives: [
        {
          attributes: {
            POSITION: 0,
            NORMAL: 1,
            JOINTS_0: 2,
            WEIGHTS_0: 3,
          },
          indices: 4,
          material: 0,
        },
      ],
    },
  ],
  materials: [
    {
      name: 'Body',
      doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.85, 1], metallicFactor: 0, roughnessFactor: 0.8 },
    },
  ],
  skins: [
    {
      joints: BONES.map((_, index) => index),
      inverseBindMatrices: 5,
      skeleton: rootBoneIndex,
    },
  ],
  accessors: [
    {
      bufferView: 0,
      componentType: 5126, // FLOAT
      count: vertexCount,
      type: 'VEC3',
      min: positionMin,
      max: positionMax,
    },
    { bufferView: 1, componentType: 5126, count: vertexCount, type: 'VEC3' },
    { bufferView: 2, componentType: 5121, count: vertexCount, type: 'VEC4' }, // UNSIGNED_BYTE
    { bufferView: 3, componentType: 5126, count: vertexCount, type: 'VEC4' },
    { bufferView: 4, componentType: 5123, count: indices.length, type: 'SCALAR' }, // UNSIGNED_SHORT
    { bufferView: 5, componentType: 5126, count: BONES.length, type: 'MAT4' },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: positionByteOffset, byteLength: positionBuffer.length, target: 34962 },
    { buffer: 0, byteOffset: normalByteOffset, byteLength: normalBuffer.length, target: 34962 },
    { buffer: 0, byteOffset: jointsByteOffset, byteLength: jointsBuffer.length, target: 34962 },
    { buffer: 0, byteOffset: weightsByteOffset, byteLength: weightsBuffer.length, target: 34962 },
    { buffer: 0, byteOffset: indicesByteOffset, byteLength: indicesBuffer.length, target: 34963 },
    { buffer: 0, byteOffset: inverseBindMatricesByteOffset, byteLength: inverseBindMatricesBuffer.length },
  ],
  buffers: [{ byteLength: binaryBuffer.length }],
  extensions: {
    VRMC_vrm: {
      specVersion: '1.0',
      meta: {
        name: 'Holo test avatar',
        version: '1.0',
        authors: ['Holo project'],
        licenseUrl: 'https://vrm.dev/licenses/1.0/',
        avatarPermission: 'everyone',
        commercialUsage: 'personalNonProfit',
        creditNotation: 'unnecessary',
        allowRedistribution: true,
        modification: 'allowModificationRedistribution',
      },
      humanoid: {
        humanBones: Object.fromEntries(BONES.map((bone, index) => [bone.name, { node: index }])),
      },
    },
  },
}

// ---- Pack as GLB (binary glTF): 12-byte header + JSON chunk + BIN chunk ----
const jsonText = JSON.stringify(gltf)
const jsonChunk = pad4in(Buffer.from(jsonText, 'utf8'), 0x20)
const binChunk = pad4in(binaryBuffer, 0x00)

function pad4in(buffer, fillByte) {
  const remainder = buffer.length % 4
  if (remainder === 0) return buffer
  return Buffer.concat([buffer, Buffer.alloc(4 - remainder, fillByte)])
}

const totalLength = 12 + 8 + jsonChunk.length + 8 + binChunk.length
const glb = Buffer.alloc(totalLength)

let offset = 0
glb.writeUInt32LE(0x46546c67, offset) // magic "glTF"
offset += 4
glb.writeUInt32LE(2, offset) // version
offset += 4
glb.writeUInt32LE(totalLength, offset)
offset += 4

glb.writeUInt32LE(jsonChunk.length, offset)
offset += 4
glb.writeUInt32LE(0x4e4f534a, offset) // "JSON"
offset += 4
jsonChunk.copy(glb, offset)
offset += jsonChunk.length

glb.writeUInt32LE(binChunk.length, offset)
offset += 4
glb.writeUInt32LE(0x004e4942, offset) // "BIN\0"
offset += 4
binChunk.copy(glb, offset)
offset += binChunk.length

mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true })
writeFileSync(OUTPUT_PATH, glb)
console.log(`Wrote ${OUTPUT_PATH} (${glb.length} bytes, ${BONES.length} bones, ${vertexCount} vertices)`)
