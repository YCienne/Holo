import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { subscribeToControlMessages } from './controlMessages'
import { createPeerConnection } from './createPeerConnection'
import {
  FakeRTCDataChannel,
  FakeRTCPeerConnection,
  latestPeerConnection,
} from './testSupport/fakeRtcPeerConnection'

function fakeStreamWithTracks(kinds: string[]): MediaStream {
  const tracks = kinds.map((kind) => ({ kind }) as unknown as MediaStreamTrack)
  return {
    getAudioTracks: () => tracks.filter((track) => track.kind === 'audio'),
    getTracks: () => tracks,
  } as unknown as MediaStream
}

function handlers() {
  return {
    onIceCandidate: vi.fn(),
    onConnectionStateChange: vi.fn(),
    onDataChannels: vi.fn(),
    onRemoteAudio: vi.fn(),
  }
}

beforeEach(() => {
  FakeRTCPeerConnection.instances = []
  vi.stubGlobal('RTCPeerConnection', FakeRTCPeerConnection)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createPeerConnection', () => {
  it('creates and sets a local offer', async () => {
    const pc = createPeerConnection({ iceServers: [] }, handlers())

    const sdp = await pc.createOffer()

    expect(sdp).toBe('fake-offer-sdp')
    expect(latestPeerConnection().localDescription).toEqual({ type: 'offer', sdp: 'fake-offer-sdp' })
  })

  it('sets the remote offer and creates a local answer', async () => {
    const pc = createPeerConnection({ iceServers: [] }, handlers())

    const sdp = await pc.createAnswerFor('remote-offer-sdp')

    expect(sdp).toBe('fake-answer-sdp')
    expect(latestPeerConnection().remoteDescription).toEqual({ type: 'offer', sdp: 'remote-offer-sdp' })
    expect(latestPeerConnection().localDescription).toEqual({ type: 'answer', sdp: 'fake-answer-sdp' })
  })

  it('sets the remote answer when accepting one', async () => {
    const pc = createPeerConnection({ iceServers: [] }, handlers())

    await pc.acceptAnswer('remote-answer-sdp')

    expect(latestPeerConnection().remoteDescription).toEqual({ type: 'answer', sdp: 'remote-answer-sdp' })
  })

  it('only ever adds audio tracks, never video', () => {
    const pc = createPeerConnection({ iceServers: [] }, handlers())

    pc.addAudioTrack(fakeStreamWithTracks(['audio', 'video']))

    const addedKinds = latestPeerConnection().addedTracks.map((track) => track.kind)
    expect(addedKinds).toEqual(['audio'])
  })

  it('hands over the remote audio stream, and ignores any other track kind', () => {
    const onRemoteAudio = vi.fn()
    createPeerConnection({ iceServers: [] }, { ...handlers(), onRemoteAudio })
    const stream = fakeStreamWithTracks(['audio'])

    latestPeerConnection().ontrack?.({ track: { kind: 'video' }, streams: [stream] })
    expect(onRemoteAudio).not.toHaveBeenCalled()

    latestPeerConnection().ontrack?.({ track: { kind: 'audio' }, streams: [stream] })
    expect(onRemoteAudio).toHaveBeenCalledExactlyOnceWith(stream)
  })

  it('forwards local ICE candidates to the handler', () => {
    const onIceCandidate = vi.fn()
    createPeerConnection({ iceServers: [] }, { ...handlers(), onIceCandidate })
    const candidate = { candidate: 'c' } as unknown as RTCIceCandidate

    latestPeerConnection().onicecandidate?.({ candidate })

    expect(onIceCandidate).toHaveBeenCalledWith(candidate)
  })

  it('does not forward the null end-of-candidates signal', () => {
    const onIceCandidate = vi.fn()
    createPeerConnection({ iceServers: [] }, { ...handlers(), onIceCandidate })

    latestPeerConnection().onicecandidate?.({ candidate: null })

    expect(onIceCandidate).not.toHaveBeenCalled()
  })

  it('forwards connection state changes to the handler', () => {
    const onConnectionStateChange = vi.fn()
    createPeerConnection({ iceServers: [] }, { ...handlers(), onConnectionStateChange })
    const pc = latestPeerConnection()

    pc.connectionState = 'connected'
    pc.onconnectionstatechange?.()

    expect(onConnectionStateChange).toHaveBeenCalledWith('connected')
  })

  it('closes the underlying connection', () => {
    const pc = createPeerConnection({ iceServers: [] }, handlers())

    pc.close()

    expect(latestPeerConnection().connectionState).toBe('closed')
  })

  it('creates an unordered, no-retransmit movement channel and a reliable control channel when offering', async () => {
    const pc = createPeerConnection({ iceServers: [] }, handlers())

    await pc.createOffer()

    const created = latestPeerConnection().createdDataChannels
    const movement = created.find((channel) => channel.label === 'movement')
    const control = created.find((channel) => channel.label === 'control')
    expect(movement?.ordered).toBe(false)
    expect(movement?.maxRetransmits).toBe(0)
    expect(control?.ordered).toBe(true)
  })

  it('calls onDataChannels once both channels it created are ready', async () => {
    const onDataChannels = vi.fn()
    const pc = createPeerConnection(
      { iceServers: [] },
      { ...handlers(), onDataChannels },
    )

    await pc.createOffer()

    expect(onDataChannels).toHaveBeenCalledOnce()
    const [channels] = onDataChannels.mock.calls[0] as [{ movement: unknown; control: unknown }]
    expect(channels.movement).toBeDefined()
    expect(channels.control).toBeDefined()
  })

  it('keeps control messages that arrive before anything has subscribed', () => {
    createPeerConnection({ iceServers: [] }, handlers())
    const control = new FakeRTCDataChannel('control')
    latestPeerConnection().ondatachannel?.({ channel: control })
    control.simulateMessage(JSON.stringify({ type: 'hologram', state: 'off' }))

    const onMessage = vi.fn()
    subscribeToControlMessages(control as unknown as RTCDataChannel, onMessage)
    expect(onMessage).toHaveBeenCalledExactlyOnceWith({ type: 'hologram', state: 'off' })
  })

  it('calls onDataChannels once both channels arrive via ondatachannel (the answering side)', () => {
    const onDataChannels = vi.fn()
    createPeerConnection(
      { iceServers: [] },
      { ...handlers(), onDataChannels },
    )
    const pc = latestPeerConnection()

    pc.simulateIncomingDataChannel(new FakeRTCDataChannel('movement', { ordered: false, maxRetransmits: 0 }))
    expect(onDataChannels).not.toHaveBeenCalled()

    pc.simulateIncomingDataChannel(new FakeRTCDataChannel('control', { ordered: true }))
    expect(onDataChannels).toHaveBeenCalledOnce()
  })
})
