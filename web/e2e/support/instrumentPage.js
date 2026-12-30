// Runs in the page before the app. Counts what really goes through WebRTC,
// and sends the call through the test's own network (see testNetwork.ts).
const peerConnections = []
const trackKinds = new Set()
let posesSent = 0
let posesReceived = 0

const isPose = (data) => typeof data === 'string' && JSON.parse(data).type === 'pose'

function countReceived(channel) {
  channel.addEventListener('message', (event) => {
    if (isPose(event.data)) posesReceived += 1
  })
  return channel
}

const originalSend = RTCDataChannel.prototype.send
RTCDataChannel.prototype.send = function (data) {
  if (isPose(data)) posesSent += 1
  return originalSend.call(this, data)
}

window.RTCPeerConnection = class extends RTCPeerConnection {
  constructor(config) {
    super(config)
    peerConnections.push(this)
    this.addEventListener('datachannel', (event) => countReceived(event.channel))
  }

  createDataChannel(...args) {
    return countReceived(super.createDataChannel(...args))
  }

  addTrack(track, ...streams) {
    trackKinds.add(track.kind)
    return super.addTrack(track, ...streams)
  }

  addTransceiver(trackOrKind, init) {
    trackKinds.add(typeof trackOrKind === 'string' ? trackOrKind : trackOrKind.kind)
    return super.addTransceiver(trackOrKind, init)
  }

  async addIceCandidate(candidate) {
    const line = await window.routeCandidate(candidate.candidate)
    if (line) await super.addIceCandidate({ ...candidate, candidate: line })
  }
}

window.holoTest = {
  async report() {
    const current = peerConnections.at(-1)
    let voicePacketsReceived = 0
    if (current && current.connectionState !== 'closed') {
      const stats = await current.getStats()
      stats.forEach((entry) => {
        if (entry.type === 'inbound-rtp' && entry.kind === 'audio')
          voicePacketsReceived = entry.packetsReceived
      })
    }
    // Every kind of media ever added, or agreed on with the other side.
    const kinds = new Set(trackKinds)
    for (const pc of peerConnections) {
      for (const description of [pc.localDescription, pc.remoteDescription]) {
        for (const [, kind] of (description?.sdp ?? '').matchAll(/^m=(\w+)/gm)) {
          if (kind !== 'application') kinds.add(kind) // the data channels
        }
      }
    }
    return {
      connections: peerConnections.length,
      mediaKinds: [...kinds],
      posesSent,
      posesReceived,
      voicePacketsReceived,
    }
  },
}
