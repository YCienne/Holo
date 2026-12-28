import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { FaceLandmarker, FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import {
  FakeRTCPeerConnection,
  latestPeerConnection,
} from '../connection/testSupport/fakeRtcPeerConnection'
import { FakeWebSocket, latestSocket } from '../connection/testSupport/fakeWebSocket'
import { CallScreen } from './CallScreen'

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  PoseLandmarker: { createFromOptions: vi.fn() },
  FaceLandmarker: { createFromOptions: vi.fn() },
}))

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
  vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({
    wasmLoaderPath: '/wasm/vision_wasm_internal.js',
    wasmBinaryPath: '/wasm/vision_wasm_internal.wasm',
  })
  vi.mocked(PoseLandmarker.createFromOptions).mockResolvedValue({
    detectForVideo: vi.fn().mockReturnValue({ worldLandmarks: [[]] }),
    close: vi.fn(),
  } as unknown as PoseLandmarker)
  vi.mocked(FaceLandmarker.createFromOptions).mockResolvedValue({
    detectForVideo: vi.fn().mockReturnValue({ faceBlendshapes: [], facialTransformationMatrixes: [] }),
    close: vi.fn(),
  } as unknown as FaceLandmarker)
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
    const detectForVideo = vi.fn().mockImplementation(() => {
      throw new Error('GPU context lost')
    })
    vi.mocked(PoseLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo,
      close: vi.fn(),
    } as unknown as PoseLandmarker)
    render(<CallScreen code="ABC123" link="https://holo.example/?room=ABC123" onEnded={vi.fn()} />)
    await connectCall()

    const video = document.querySelector('video')
    if (video) {
      Object.defineProperty(video, 'readyState', { value: 2, configurable: true })
      Object.defineProperty(video, 'currentTime', { value: 1, configurable: true })
    }
    act(() => {
      vi.mocked(requestAnimationFrame).mock.calls.at(-1)?.[0]?.(0)
    })

    expect(await screen.findByText('GPU context lost')).toBeInTheDocument()
  })
})
