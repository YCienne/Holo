import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ATTEMPT_MS,
  CONNECTION_LOST,
  GIVE_UP_MS,
  RETRY_DELAY_MS,
  SELF_RECOVERY_MS,
  startCallSession,
} from './startCallSession'
import type { CallSession } from './startCallSession'
import { FakeRTCPeerConnection, latestPeerConnection } from './testSupport/fakeRtcPeerConnection'
import { FakeWebSocket, latestSocket } from './testSupport/fakeWebSocket'

const track = { kind: 'audio' } as unknown as MediaStreamTrack
const microphone = { getAudioTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream

const handlers = {
  onStatus: vi.fn(),
  onChannels: vi.fn(),
  onRemoteAudio: vi.fn(),
  onActiveConnection: vi.fn(),
}
let session: CallSession

function sockets(): number {
  return FakeWebSocket.instances.length
}

function connections(): number {
  return FakeRTCPeerConnection.instances.length
}

function changeState(state: RTCPeerConnectionState, pc = latestPeerConnection()): void {
  pc.connectionState = state
  pc.onconnectionstatechange?.()
}

async function receive(message: unknown, socket = latestSocket()): Promise<void> {
  socket.receive(JSON.stringify(message))
  await vi.advanceTimersByTimeAsync(0)
}

function joinIds(): unknown[] {
  return FakeWebSocket.instances
    .flatMap((socket) => socket.sent)
    .map((raw) => JSON.parse(raw) as { type: string; clientId?: string })
    .filter(({ type }) => type === 'join')
    .map(({ clientId }) => clientId)
}

beforeEach(async () => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  FakeWebSocket.instances = []
  FakeRTCPeerConnection.instances = []
  vi.stubGlobal('WebSocket', FakeWebSocket)
  vi.stubGlobal('RTCPeerConnection', FakeRTCPeerConnection)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ iceServers: [] }) }))

  // Every test starts from a connected call, made by offering.
  session = startCallSession('ABC123', microphone, handlers)
  await vi.advanceTimersByTimeAsync(0)
  latestSocket().open()
  await receive({ type: 'peer-joined' })
  changeState('connected')
  handlers.onStatus.mockClear()
})

afterEach(() => {
  session.close()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('startCallSession, once connected', () => {
  it('carries on when only the server connection is lost or the server says the other person left', async () => {
    await receive({ type: 'peer-left' })
    latestSocket().close()
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS * 2)

    expect(handlers.onStatus).not.toHaveBeenCalled()
    expect(latestPeerConnection().connectionState).toBe('connected')
  })

  it('shows reconnecting at once, but does nothing more if the browser recovers by itself', async () => {
    changeState('disconnected')
    expect(handlers.onStatus).toHaveBeenLastCalledWith('reconnecting')
    expect(handlers.onActiveConnection).toHaveBeenLastCalledWith(null)

    await vi.advanceTimersByTimeAsync(SELF_RECOVERY_MS - 1)
    changeState('connected')
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS * 2)

    expect(handlers.onStatus).toHaveBeenLastCalledWith('connected')
    expect(sockets()).toBe(1)
    expect(connections()).toBe(1)
  })

  it('otherwise rejoins as the same client and offers over a new connection', async () => {
    const oldConnection = latestPeerConnection()
    changeState('disconnected')
    await vi.advanceTimersByTimeAsync(SELF_RECOVERY_MS)
    expect(sockets()).toBe(2)
    latestSocket().open()
    const [firstId, secondId] = joinIds()
    expect(secondId).toBe(firstId)
    expect(firstId).toMatch(/^[\w-]{16,64}$/)

    await receive({ type: 'peer-joined' })
    expect(connections()).toBe(2)
    expect(oldConnection.connectionState).toBe('closed')
    expect(latestPeerConnection().addedTracks).toEqual([track])
    expect(latestSocket().sent).toContain(JSON.stringify({ type: 'offer', sdp: 'fake-offer-sdp' }))
    expect(handlers.onChannels).toHaveBeenCalledTimes(2)

    changeState('connected')
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS * 2)
    expect(handlers.onStatus).toHaveBeenLastCalledWith('connected')
    expect(sockets()).toBe(2)
  })

  it('rejoins at once when the connection has failed', async () => {
    changeState('failed')
    await vi.advanceTimersByTimeAsync(0)

    expect(sockets()).toBe(2)
  })

  it('answers over a new connection when the other side offers again', async () => {
    await receive({ type: 'offer', sdp: 'new-offer' })

    expect(connections()).toBe(2)
    expect(latestPeerConnection().remoteDescription).toEqual({ type: 'offer', sdp: 'new-offer' })
    expect(handlers.onStatus).toHaveBeenLastCalledWith('reconnecting')
  })

  it('reconnects with a newly fetched relay login, or the old one if the server does not answer', async () => {
    const newServers = [{ urls: 'turn:relay.test:3478', username: 'new', credential: 'new' }]
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ iceServers: newServers }))
    await receive({ type: 'peer-joined' })
    expect(latestPeerConnection().config).toEqual({ iceServers: newServers })

    vi.mocked(fetch).mockRejectedValueOnce(new Error('timed out'))
    await receive({ type: 'peer-joined' })
    expect(connections()).toBe(3)
    expect(latestPeerConnection().config).toEqual({ iceServers: newServers })
  })

  it('does not build a connection if it rejoined while waiting for the relay login', async () => {
    let answer: (response: Response) => void = () => undefined
    vi.mocked(fetch).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    await receive({ type: 'peer-joined' })
    await vi.advanceTimersByTimeAsync(ATTEMPT_MS) // rejoins
    answer(Response.json({ iceServers: [] }))
    await vi.advanceTimersByTimeAsync(0)

    expect(sockets()).toBe(2)
    expect(connections()).toBe(1)
  })

  it('keeps trying while there is no network, then gives up after 30 seconds', async () => {
    changeState('disconnected')
    await vi.advanceTimersByTimeAsync(SELF_RECOVERY_MS)
    latestSocket().close() // could not connect
    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS)
    expect(sockets()).toBe(3)
    await vi.advanceTimersByTimeAsync(ATTEMPT_MS) // this one just hangs
    expect(sockets()).toBe(4)

    await vi.advanceTimersByTimeAsync(GIVE_UP_MS - SELF_RECOVERY_MS - RETRY_DELAY_MS - ATTEMPT_MS - 1)
    expect(handlers.onStatus).toHaveBeenLastCalledWith('reconnecting')
    await vi.advanceTimersByTimeAsync(1)
    expect(handlers.onStatus).toHaveBeenLastCalledWith('error', CONNECTION_LOST)

    const socketsAtTheEnd = sockets()
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS)
    expect(sockets()).toBe(socketsAtTheEnd)
    expect(latestPeerConnection().connectionState).toBe('closed')
  })

  it('does not extend the 30 seconds when an attempt fails', async () => {
    changeState('disconnected')
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS - 5000)
    await receive({ type: 'peer-joined' })
    changeState('failed')
    await vi.advanceTimersByTimeAsync(5000)

    expect(handlers.onStatus).toHaveBeenLastCalledWith('error', CONNECTION_LOST)
  })

  it('tries again if its own place in the room is still taken', async () => {
    changeState('failed')
    await vi.advanceTimersByTimeAsync(0)
    await receive({ type: 'room-full' })
    latestSocket().close()
    await vi.advanceTimersByTimeAsync(RETRY_DELAY_MS)

    expect(sockets()).toBe(3)
    expect(handlers.onStatus).toHaveBeenLastCalledWith('reconnecting')
  })

  it('gives up straight away if the room no longer exists', async () => {
    changeState('failed')
    await vi.advanceTimersByTimeAsync(0)
    await receive({ type: 'error', code: 'room-not-found', message: 'No room' })

    expect(handlers.onStatus).toHaveBeenLastCalledWith('error', CONNECTION_LOST)
  })

  it('ignores messages from a server connection it has replaced', async () => {
    const oldSocket = latestSocket()
    changeState('failed')
    await vi.advanceTimersByTimeAsync(0)

    await receive({ type: 'peer-joined' }, oldSocket)

    expect(connections()).toBe(1)
  })

  it('stops everything when closed while reconnecting', async () => {
    changeState('disconnected')
    session.close()
    handlers.onStatus.mockClear()
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS * 2)

    expect(sockets()).toBe(1)
    expect(handlers.onStatus).not.toHaveBeenCalled()
  })
})
