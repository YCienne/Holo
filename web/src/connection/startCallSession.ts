import type { ServerMessage } from '../shared'
import { createPeerConnection } from './createPeerConnection'
import type { DataChannels, PeerConnection } from './createPeerConnection'
import { fetchIceConfig, refreshIceConfig } from './fetchIceConfig'
import { connectSignalling } from './signallingClient'
import type { SignallingClient } from './signallingClient'
import { getSignallingWebSocketUrl } from './signallingUrl'

export type CallStatus =
  | 'connecting'
  | 'waiting-for-peer'
  | 'connected'
  | 'reconnecting'
  | 'room-full'
  | 'error'
  | 'ended'

// Browsers often get over a short drop by themselves, which is quicker than
// setting up a new connection.
export const SELF_RECOVERY_MS = 3000
// How long one attempt gets. Setting up a relayed call takes a few seconds.
export const ATTEMPT_MS = 8000
// Keeps an attempt that fails at once (no network at all) from being repeated
// in a tight loop.
export const RETRY_DELAY_MS = 1000
// From the moment the connection dropped until we give up (CLAUDE.md:
// "Reconnecting (up to about 30 seconds)").
export const GIVE_UP_MS = 30_000

// Relay logins can expire during a long call, so reconnecting asks for new
// ones, but not for long: the ones we have usually still work.
const ICE_CONFIG_REFRESH_MS = 2000

export const CONNECTION_LOST = 'The connection was lost'

export interface CallSessionHandlers {
  onStatus: (status: CallStatus, error?: string) => void
  onChannels: (channels: DataChannels) => void
  onRemoteAudio: (stream: MediaStream) => void
  // The connection carrying the call, or null while there is none.
  onActiveConnection: (connection: PeerConnection | null) => void
}

export interface CallSession {
  close(): void
}

// Runs one call from joining the room to leaving it: who offers (whoever
// receives peer-joined, per docs/protocol.md), exchanging answers and ICE
// candidates, and getting the call back after the connection drops.
//
// Reconnecting is joining the room again. The other side then gets
// `peer-joined` and offers over a brand-new peer connection, exactly as at
// the start of the call. If both sides rejoin, the server handles them one
// after the other, and the later `peer-joined` decides who offers.
export function startCallSession(roomCode: string, localStream: MediaStream, handlers: CallSessionHandlers): CallSession {
  // Lets the server replace this browser's own dead connection. Kept only for
  // this call (docs/protocol.md, `join`).
  const clientId = crypto.randomUUID()

  let closed = false
  let iceConfig: RTCConfiguration = {}
  let signalling: SignallingClient | null = null
  let peerConnection: PeerConnection | null = null
  // Whether `peerConnection` has taken part in an offer or answer. A used one
  // can't be reused for a new connection.
  let negotiated = false
  let everConnected = false
  let reconnecting = false
  let attemptTimer: ReturnType<typeof setTimeout> | undefined
  let giveUpTimer: ReturnType<typeof setTimeout> | undefined
  // Messages are handled strictly one after another. Handling is async, and
  // an ICE candidate must not overtake the offer it belongs to.
  let queue: Promise<void> = Promise.resolve()

  function close(): void {
    closed = true
    clearTimeout(attemptTimer)
    clearTimeout(giveUpTimer)
    signalling?.close()
    peerConnection?.close()
  }

  function end(status: CallStatus, error?: string): void {
    if (closed) return
    close()
    handlers.onActiveConnection(null)
    handlers.onStatus(status, error)
  }

  function scheduleRejoin(delay: number): void {
    clearTimeout(attemptTimer)
    attemptTimer = setTimeout(() => {
      openSignalling()
      scheduleRejoin(ATTEMPT_MS)
    }, delay)
  }

  function startReconnecting(rejoinDelay: number): void {
    scheduleRejoin(rejoinDelay)
    if (reconnecting) return
    reconnecting = true
    handlers.onActiveConnection(null)
    handlers.onStatus('reconnecting')
    giveUpTimer = setTimeout(() => {
      end('error', CONNECTION_LOST)
    }, GIVE_UP_MS)
  }

  function handleConnectionState(connection: PeerConnection, state: RTCPeerConnectionState): void {
    if (closed || connection !== peerConnection) return
    if (state === 'connected') {
      everConnected = true
      reconnecting = false
      clearTimeout(attemptTimer)
      clearTimeout(giveUpTimer)
      handlers.onActiveConnection(connection)
      handlers.onStatus('connected')
    } else if (state === 'failed' && !everConnected) {
      end('error', 'Connection failed')
    } else if (state === 'failed') {
      startReconnecting(reconnecting ? RETRY_DELAY_MS : 0)
    } else if (state === 'disconnected' && !reconnecting) {
      startReconnecting(SELF_RECOVERY_MS)
    }
  }

  function replacePeerConnection(): PeerConnection {
    peerConnection?.close()
    negotiated = false
    const connection = createPeerConnection(iceConfig, {
      onIceCandidate: (candidate) => {
        if (connection === peerConnection) signalling?.sendIceCandidate(candidate.toJSON())
      },
      onConnectionStateChange: (state) => {
        handleConnectionState(connection, state)
      },
      onDataChannels: (channels) => {
        if (!closed && connection === peerConnection) handlers.onChannels(channels)
      },
      onRemoteAudio: (stream) => {
        if (!closed && connection === peerConnection) handlers.onRemoteAudio(stream)
      },
    })
    connection.addAudioTrack(localStream)
    peerConnection = connection
    return connection
  }

  // A connection ready for a new offer or answer, or null if `client` was
  // replaced in the meantime.
  async function takeFreshConnection(client: SignallingClient): Promise<PeerConnection | null> {
    if (everConnected) {
      // The other side is back, so give this attempt its full time. It also
      // keeps the two sides from interrupting each other by rejoining in turns.
      startReconnecting(ATTEMPT_MS)
      iceConfig = (await refreshIceConfig(ICE_CONFIG_REFRESH_MS)) ?? iceConfig
      if (closed || client !== signalling) return null
    }
    const connection = peerConnection === null || negotiated ? replacePeerConnection() : peerConnection
    negotiated = true
    return connection
  }

  async function handleMessage(message: ServerMessage, client: SignallingClient): Promise<void> {
    switch (message.type) {
      case 'peer-joined': {
        const connection = await takeFreshConnection(client)
        if (connection) client.sendOffer(await connection.createOffer())
        break
      }
      case 'offer': {
        const connection = await takeFreshConnection(client)
        if (connection) client.sendAnswer(await connection.createAnswerFor(message.sdp))
        break
      }
      case 'answer':
        await peerConnection?.acceptAnswer(message.sdp)
        break
      case 'ice-candidate':
        await peerConnection?.addIceCandidate(message.candidate)
        break
      case 'peer-left':
        // Once connected, voice and movement don't go through the server, so
        // this alone doesn't mean the call is over.
        if (!everConnected) handlers.onStatus('waiting-for-peer')
        break
      case 'room-full':
        // While reconnecting, try again: our own place may not be free yet.
        if (!everConnected) end('room-full')
        break
      case 'error':
        if (!everConnected) end('error', message.message)
        // The server restarted and forgot the room, so trying again is no use.
        else if (reconnecting && message.code === 'room-not-found') end('error', CONNECTION_LOST)
        break
    }
  }

  function openSignalling(): void {
    // Forget the old client before closing it, so that its close event isn't
    // taken for the new one's.
    const previous = signalling
    signalling = null
    previous?.close()

    const client = connectSignalling(getSignallingWebSocketUrl(roomCode), clientId, {
      onOpen: () => {
        if (client === signalling && !everConnected) handlers.onStatus('waiting-for-peer')
      },
      onMessage: (message) => {
        queue = queue
          .then(async () => {
            if (!closed && client === signalling) await handleMessage(message, client)
          })
          .catch((error: unknown) => {
            // Expected now and then while reconnecting: an answer or candidate
            // for a connection that has just been replaced.
            console.warn(`[connection] could not handle a ${message.type} message`, error)
          })
      },
      onClose: () => {
        if (closed || client !== signalling) return
        signalling = null
        if (reconnecting) scheduleRejoin(RETRY_DELAY_MS)
        // While connected, carry on: the call doesn't go through the server.
        else if (!everConnected) end('ended')
      },
    })
    signalling = client
  }

  async function start(): Promise<void> {
    iceConfig = await fetchIceConfig()
    if (closed) return
    replacePeerConnection()
    openSignalling()
  }

  start().catch((error: unknown) => {
    end('error', error instanceof Error ? error.message : 'Could not start the call')
  })

  return { close }
}
