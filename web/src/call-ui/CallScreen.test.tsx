import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  FakeRTCPeerConnection,
  latestPeerConnection,
} from '../connection/testSupport/fakeRtcPeerConnection'
import { FakeWebSocket, latestSocket } from '../connection/testSupport/fakeWebSocket'
import { latestDetectorWorker, stubDetectorWorkers } from '../tracking/testSupport/fakeDetectorWorker'
import { CallScreen } from './CallScreen'

// Avatar rendering needs a real WebGL context jsdom doesn't provide; this
// screen's own tests are about call wiring and controls, not rendering.
vi.mock('../avatar', () => ({
  AvatarScene: () => null,
}))

function fakeMediaStream(): MediaStream {
  const track = { kind: 'media', enabled: true, stop: vi.fn() } as unknown as MediaStreamTrack
  return { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream
}

function findControlChannel() {
  const channel = latestPeerConnection().createdDataChannels.find((c) => c.label === 'control')
  if (!channel) throw new Error('no control channel was created')
  return channel
}

async function connectCall(): Promise<void> {
  await waitFor(() => {
    expect(FakeWebSocket.instances).toHaveLength(1)
  })
  act(() => {
    latestSocket().open()
    latestSocket().receive(JSON.stringify({ type: 'peer-joined' }))
  })
  await waitFor(() => {
    expect(FakeRTCPeerConnection.instances).toHaveLength(1)
  })
  const pc = latestPeerConnection()
  act(() => {
    pc.connectionState = 'connected'
    pc.onconnectionstatechange?.()
  })
  await waitFor(() => {
    expect(screen.getByText('Hang up')).toBeInTheDocument()
  })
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
  vi.stubGlobal('requestAnimationFrame', vi.fn().mockReturnValue(1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: vi.fn().mockResolvedValue(fakeMediaStream()) },
    configurable: true,
  })
  stubDetectorWorkers()
})

afterEach(() => {
  cleanup()
  // @ts-expect-error -- jsdom has no mediaDevices of its own to restore.
  delete navigator.mediaDevices
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('CallScreen', () => {
  it('shows the waiting screen with the shareable link before the peer joins', async () => {
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={vi.fn()} />)

    expect(await screen.findByText('Waiting for the other person to join...')).toBeInTheDocument()
    expect(screen.getByDisplayValue('https://holo.example/?room=ABC123')).toBeInTheDocument()
  })

  it('shows the call controls once connected', async () => {
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={vi.fn()} />)

    await connectCall()

    expect(screen.getByText('Turn hologram off')).toBeInTheDocument()
    expect(screen.getByText('Mute')).toBeInTheDocument()
  })

  it('shows the camera in the preview when it was ready before the call connected', async () => {
    const stream = fakeMediaStream()
    vi.mocked(navigator.mediaDevices.getUserMedia).mockResolvedValue(stream)
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={vi.fn()} />)

    // The waiting screen has no video element, and tracking reads its
    // camera frames from that element once the call screen replaces it.
    expect(await screen.findByText('Waiting for the other person to join...')).toBeInTheDocument()
    expect(document.querySelector('video')).toBeNull()
    await connectCall()

    expect(document.querySelector('video')?.srcObject).toBe(stream)
  })

  it('says the avatar is getting ready until the first pose frame', async () => {
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={vi.fn()} />)
    await connectCall()
    expect(screen.getByText(/Getting your avatar ready/)).toBeInTheDocument()

    act(() => {
      latestDetectorWorker('face').emit({ type: 'detected', t: 1, detection: { head: [0, 0, 0, 1], face: {} } })
    })
    expect(screen.getByText(/Getting your avatar ready/)).toBeInTheDocument()
    act(() => {
      latestDetectorWorker('pose').emit({ type: 'detected', t: 1, detection: {} })
    })
    expect(screen.queryByText(/Getting your avatar ready/)).toBeNull()

    // Turning the hologram back on starts tracking from scratch.
    fireEvent.click(screen.getByText('Turn hologram off'))
    expect(screen.queryByText(/Getting your avatar ready/)).toBeNull()
    fireEvent.click(screen.getByText('Turn hologram on'))
    expect(screen.getByText(/Getting your avatar ready/)).toBeInTheDocument()
  })

  it("plays the other person's voice", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={vi.fn()} />)
    await connectCall()

    const voice = fakeMediaStream()
    act(() => {
      latestPeerConnection().ontrack?.({ track: { kind: 'audio' }, streams: [voice] })
    })

    expect(document.querySelector('audio')?.srcObject).toBe(voice)
    expect(play).toHaveBeenCalled()
    play.mockRestore()
  })

  it('shows "Weak connection" only while the other side is frozen', async () => {
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={vi.fn()} />)
    await connectCall()

    function receiveQuality(level: string): void {
      act(() => {
        findControlChannel().simulateMessage(JSON.stringify({ type: 'quality', level }))
      })
    }

    receiveQuality('reduced')
    expect(screen.queryByText('Weak connection')).toBeNull()
    receiveQuality('frozen')
    expect(screen.getByText('Weak connection')).toBeInTheDocument()
    receiveQuality('reduced')
    expect(screen.queryByText('Weak connection')).toBeNull()
  })

  it('tells you, and the other side, when your own connection freezes your avatar', async () => {
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={vi.fn()} />)
    await connectCall()
    act(() => {
      findControlChannel().simulateOpen()
    })
    expect(screen.queryByText('Your connection is weak')).toBeNull()

    latestPeerConnection().stats = [{ id: 'R', type: 'remote-inbound-rtp', kind: 'audio', fractionLost: 0.5 }]

    // Real time: it takes three readings, a second apart.
    expect(await screen.findByText('Your connection is weak', undefined, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.queryByText('Weak connection')).toBeNull()
    await waitFor(() => {
      expect(findControlChannel().sent).toContain(JSON.stringify({ type: 'quality', level: 'frozen' }))
    })
  }, 15_000)

  it('stays on the call screen and shows "Reconnecting" while the connection is down', async () => {
    const onEnded = vi.fn()
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={onEnded} />)
    await connectCall()
    const pc = latestPeerConnection()

    function changeState(state: RTCPeerConnectionState): void {
      act(() => {
        pc.connectionState = state
        pc.onconnectionstatechange?.()
      })
    }

    changeState('disconnected')
    expect(screen.getByText('Reconnecting')).toBeInTheDocument()
    expect(screen.getByText('Hang up')).toBeInTheDocument()

    changeState('connected')
    expect(screen.queryByText('Reconnecting')).toBeNull()
    expect(onEnded).not.toHaveBeenCalled()
  })

  it('sends bye and ends the call when hanging up', async () => {
    const onEnded = vi.fn()
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={onEnded} />)
    await connectCall()

    const controlChannel = findControlChannel()
    act(() => {
      controlChannel.simulateOpen()
    })
    fireEvent.click(screen.getByText('Hang up'))

    expect(controlChannel.sent).toContain(JSON.stringify({ type: 'bye' }))
    expect(onEnded).toHaveBeenCalledWith('You ended the call')
  })

  it('ends the call when the peer sends bye', async () => {
    const onEnded = vi.fn()
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={onEnded} />)
    await connectCall()

    const controlChannel = findControlChannel()
    act(() => {
      controlChannel.simulateMessage(JSON.stringify({ type: 'bye' }))
    })

    await waitFor(() => {
      expect(onEnded).toHaveBeenCalledWith('The other person ended the call')
    })
  })

  it('shows a tracking error so a frozen avatar is explained, not silent', async () => {
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={vi.fn()} />)
    await connectCall()

    act(() => {
      latestDetectorWorker('pose').emit({ type: 'detect-failed', message: 'GPU context lost' })
    })

    expect(await screen.findByText('GPU context lost')).toBeInTheDocument()
  })
})
