// Converts a column-major, flattened 4x4 rotation matrix (the shape Face
// Landmarker returns as `facialTransformationMatrixes[0].data`) into a
// quaternion [x, y, z, w]. This assumes a pure rotation with no scale,
// which holds for MediaPipe's rigid head-pose transform.
//
// This reimplements the standard trace-based matrix-to-quaternion
// algorithm (the same one Three.js's Quaternion.setFromRotationMatrix
// uses) directly, so `tracking` does not need a 3D math library just for
// this one conversion.
export function matrixToQuaternion(data: number[]): [number, number, number, number] {
  const m11 = data[0]
  const m21 = data[1]
  const m31 = data[2]
  const m12 = data[4]
  const m22 = data[5]
  const m32 = data[6]
  const m13 = data[8]
  const m23 = data[9]
  const m33 = data[10]

  const trace = m11 + m22 + m33
  let x: number
  let y: number
  let z: number
  let w: number

  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0)
    w = 0.25 / s
    x = (m32 - m23) * s
    y = (m13 - m31) * s
    z = (m21 - m12) * s
  } else if (m11 > m22 && m11 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m22 - m33)
    w = (m32 - m23) / s
    x = 0.25 * s
    y = (m12 + m21) / s
    z = (m13 + m31) / s
  } else if (m22 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m11 - m33)
    w = (m13 - m31) / s
    x = (m12 + m21) / s
    y = 0.25 * s
    z = (m23 + m32) / s
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m33 - m11 - m22)
    w = (m21 - m12) / s
    x = (m13 + m31) / s
    y = (m23 + m32) / s
    z = 0.25 * s
  }

  return [x, y, z, w]
}
