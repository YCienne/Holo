import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useCall } from './useCall'
import { FakeRTCPeerConnection, latestPeerConnection } from './testSupport/fakeRtcPeerConnection'
import { FakeWebSocket, latestSocket } from './testSupport/fakeWebSocket'

function fakeAudioStream(): MediaStream {
  const track = { kind: 'audio' } as unknown as MediaStreamTrack
  return { getAudioTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream
}

beforeEach(() => {
  FakeWebSocket.instances = []
  FakeRTCPeerConnection.instances = []
  vi.stubGlobal('WebSocket', FakeWebSocket)
  vi.stubGlobal('RTCPeerConnection', FakeRTCPeerConnection)
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ iceServers: [] }) }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useCall', () => {
  it('adds the microphone audio track to the peer connection', async () => {
    const localStream = fakeAudioStream()
    renderHook(() => useCall('ABC123', localStream))

    await waitFor(() => {
      expect(latestPeerConnection().addedTracks).toHaveLength(1)
    })
  })

  it('moves to waiting-for-peer once the signalling socket opens', async () => {
    const localStream = fakeAudioStream()
    const { result } = renderHook(() => useCall('ABC123', localStream))

    await waitFor(() => {
      expect(FakeWebSocket.instances).toHaveLength(1)
    })
    act(() => {
      latestSocket().open()
    })

    await waitFor(() => {
      expect(result.current.status).toBe('waiting-for-peer')
    })
  })

  it('creates and sends an offer when it receives peer-joined', async () => {
    const localStream = fakeAudioStream()
    renderHook(() => useCall('ABC123', localStream))
    await waitFor(() => {
      expect(FakeWebSocket.instances).toHaveLength(1)
    })

    const socket = latestSocket()
    act(() => {
      socket.open()
      socket.sent = []
      socket.receive(JSON.stringify({ type: 'peer-joined' }))
    })

    await waitFor(() => {
      expect(socket.sent).toEqual([JSON.stringify({ type: 'offer', sdp: 'fake-offer-sdp' })])
    })
  })

  it('answers an incoming offer', async () => {
    const localStream = fakeAudioStream()
    renderHook(() => useCall('ABC123', localStream))
    await waitFor(() => {
      expect(FakeWebSocket.instances).toHaveLength(1)
    })

    const socket = latestSocket()
    act(() => {
      socket.open()
      socket.sent = []
      socket.receive(JSON.stringify({ type: 'offer', sdp: 'remote-offer-sdp' }))
    })

    await waitFor(() => {
      expect(socket.sent).toEqual([JSON.stringify({ type: 'answer', sdp: 'fake-answer-sdp' })])
    })
  })

  it('forwards local ICE candidates to the signalling socket', async () => {
    const localStream = fakeAudioStream()
    renderHook(() => useCall('ABC123', localStream))
    await waitFor(() => {
      expect(FakeWebSocket.instances).toHaveLength(1)
    })

    const socket = latestSocket()
    act(() => {
      socket.open()
      socket.sent = []
    })
    await waitFor(() => {
      expect(FakeRTCPeerConnection.instances).toHaveLength(1)
    })

    const candidate = { toJSON: () => ({ candidate: 'c', sdpMid: '0', sdpMLineIndex: 0 }) } as RTCIceCandidate
    act(() => {
      latestPeerConnection().onicecandidate?.({ candidate })
    })

    await waitFor(() => {
      expect(socket.sent).toEqual([
        JSON.stringify({ type: 'ice-candidate', candidate: { candidate: 'c', sdpMid: '0', sdpMLineIndex: 0 } }),
      ])
    })
  })

  it('becomes connected when the peer connection reports connected', async () => {
    const localStream = fakeAudioStream()
    const { result } = renderHook(() => useCall('ABC123', localStream))
    await waitFor(() => {
      expect(FakeRTCPeerConnection.instances).toHaveLength(1)
    })

    const pc = latestPeerConnection()
    act(() => {
      pc.connectionState = 'connected'
      pc.onconnectionstatechange?.()
    })

    await waitFor(() => {
      expect(result.current.status).toBe('connected')
    })
  })

  it('reads connection stats once connected, and clears them when the connection fails', async () => {
    const localStream = fakeAudioStream()
    const { result } = renderHook(() => useCall('ABC123', localStream))
    await waitFor(() => {
      expect(FakeWebSocket.instances).toHaveLength(1)
    })

    const pc = latestPeerConnection()
    pc.stats = [
      { id: 'P', type: 'candidate-pair', state: 'succeeded', nominated: true, currentRoundTripTime: 0.05 },
      { id: 'R', type: 'remote-inbound-rtp', kind: 'audio', fractionLost: 0.02 },
    ]
    expect(result.current.stats).toBeNull()

    act(() => {
      pc.connectionState = 'connected'
      pc.onconnectionstatechange?.()
    })
    await waitFor(() => {
      expect(result.current.stats).toEqual({ roundTripTimeMs: 50, voicePacketLoss: 0.02, relayed: null })
    })

    act(() => {
      pc.connectionState = 'failed'
      pc.onconnectionstatechange?.()
    })
    await waitFor(() => {
      expect(result.current.stats).toBeNull()
    })
  })

  it('has no stats while the connection has dropped, and reads them again once it is back', async () => {
    const localStream = fakeAudioStream()
    const { result } = renderHook(() => useCall('ABC123', localStream))
    await waitFor(() => {
      expect(FakeRTCPeerConnection.instances).toHaveLength(1)
    })
    const pc = latestPeerConnection()
    pc.stats = [{ id: 'R', type: 'remote-inbound-rtp', kind: 'audio', fractionLost: 0.02 }]

    function changeState(state: RTCPeerConnectionState): void {
      act(() => {
        pc.connectionState = state
        pc.onconnectionstatechange?.()
      })
    }

    changeState('connected')
    await waitFor(() => {
      expect(result.current.stats?.voicePacketLoss).toBe(0.02)
    })

    changeState('disconnected')
    expect(result.current.stats).toBeNull()

    changeState('connected')
    await waitFor(() => {
      expect(result.current.stats?.voicePacketLoss).toBe(0.02)
    })
  })

  it('reports room-full when the server refuses a third person', async () => {
    const localStream = fakeAudioStream()
    const { result } = renderHook(() => useCall('ABC123', localStream))
    await waitFor(() => {
      expect(FakeWebSocket.instances).toHaveLength(1)
    })

    act(() => {
      latestSocket().receive(JSON.stringify({ type: 'room-full' }))
    })

    await waitFor(() => {
      expect(result.current.status).toBe('room-full')
    })
  })

  it('exposes the data channels once the offering side creates them', async () => {
    const localStream = fakeAudioStream()
    const { result } = renderHook(() => useCall('ABC123', localStream))
    await waitFor(() => {
      expect(FakeWebSocket.instances).toHaveLength(1)
    })

    act(() => {
      latestSocket().receive(JSON.stringify({ type: 'peer-joined' }))
    })

    await waitFor(() => {
      expect(result.current.channels).not.toBeNull()
    })
    expect(result.current.channels?.movement.label).toBe('movement')
    expect(result.current.channels?.control.label).toBe('control')
  })

  it('does nothing while code or localStream are not yet available', () => {
    renderHook(() => useCall(null, null))

    expect(FakeWebSocket.instances).toHaveLength(0)
    expect(FakeRTCPeerConnection.instances).toHaveLength(0)
  })
})
