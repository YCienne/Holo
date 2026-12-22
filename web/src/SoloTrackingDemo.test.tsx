import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FaceLandmarker, FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import SoloTrackingDemo from './SoloTrackingDemo.tsx'

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  PoseLandmarker: { createFromOptions: vi.fn() },
  FaceLandmarker: { createFromOptions: vi.fn() },
}))

// The avatar scene needs a real WebGL context (via react-three-fiber's
// Canvas), which jsdom does not provide. These tests are about the
// camera/tracking wiring, not avatar rendering, so stub it out here.
vi.mock('./avatar', () => ({
  AvatarScene: () => null,
}))

function stubGetUserMedia(getUserMedia: typeof navigator.mediaDevices.getUserMedia) {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  })
}

function stubAnimationFrame() {
  // The pose tracking loop never needs to actually run in this test; we only
  // care that the component wires the camera stream into the tracking hook.
  vi.stubGlobal('requestAnimationFrame', vi.fn().mockReturnValue(1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
}

afterEach(() => {
  // @ts-expect-error -- jsdom has no mediaDevices of its own to restore.
  delete navigator.mediaDevices
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('SoloTrackingDemo', () => {
  it('requests the camera and renders a preview once it is ready', async () => {
    stubAnimationFrame()
    const fakeStream = { getTracks: () => [] } as unknown as MediaStream
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream)
    stubGetUserMedia(getUserMedia)

    render(<SoloTrackingDemo />)

    expect(await screen.findByText('Camera status: ready')).toBeInTheDocument()
    expect(getUserMedia).toHaveBeenCalledWith({ video: true })
  })

  it('shows the camera error when permission is denied', async () => {
    stubAnimationFrame()
    const getUserMedia = vi.fn().mockRejectedValue(new Error('Permission denied'))
    stubGetUserMedia(getUserMedia)

    render(<SoloTrackingDemo />)

    expect(await screen.findByText('Camera error: Permission denied')).toBeInTheDocument()
  })

  it('starts pose tracking once the camera is ready', async () => {
    stubAnimationFrame()
    const fakeStream = { getTracks: () => [] } as unknown as MediaStream
    stubGetUserMedia(vi.fn().mockResolvedValue(fakeStream))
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

    render(<SoloTrackingDemo />)

    expect(await screen.findByText('Tracking status: tracking')).toBeInTheDocument()
  })
})
