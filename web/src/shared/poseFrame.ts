// Mirrors the `pose` message body in docs/protocol.md. `sync` (a later
// module) is responsible for wrapping this in the wire message; `tracking`
// only produces the frame.

export interface Joint {
  x: number
  y: number
  z: number
  visibility: number
}

export interface PoseFrame {
  seq: number
  t: number
  head: [number, number, number, number]
  face: Record<string, number>
  joints: Record<string, Joint>
}
