// Stands in for src/tracking/detector.worker.ts, which needs a real graphics
// card and a real person. Speaks the same messages (detectorMessages.ts), so
// everything after tracking runs for real. Reports someone waving.
const joint = (x, y, z) => ({ x, y, z, visibility: 0.99 })

function wavingJoints(t) {
  const angle = Math.sin((t / 1000) * Math.PI)
  return {
    nose: joint(0, 0.66, 0.14),
    leftShoulder: joint(0.17, 0.45, 0),
    rightShoulder: joint(-0.17, 0.45, 0),
    leftElbow: joint(0.17 + 0.28 * Math.cos(angle), 0.45 + 0.28 * Math.sin(angle), 0),
    leftWrist: joint(0.17 + 0.53 * Math.cos(angle), 0.45 + 0.53 * Math.sin(angle), 0),
    rightElbow: joint(-0.17, 0.17, 0),
    rightWrist: joint(-0.17, -0.08, 0),
    leftHip: joint(0.1, 0, 0),
    rightHip: joint(-0.1, 0, 0),
  }
}

let kind

self.onmessage = ({ data }) => {
  if (data.type === 'load') {
    kind = data.kind
    self.postMessage({ type: 'ready' })
    return
  }
  data.image.close()
  const detection =
    kind === 'pose' ? wavingJoints(data.t) : { head: [0, 0, 0, 1], face: { jawOpen: 0.1 } }
  self.postMessage({ type: 'detected', t: data.t, detection })
}
