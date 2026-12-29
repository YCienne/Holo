import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FaceLandmarker, FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import { createCommandHandler } from './createCommandHandler'
import type { DetectorEvent } from './detectorMessages'

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  PoseLandmarker: { createFromOptions: vi.fn() },
  FaceLandmarker: { createFromOptions: vi.fn() },
}))

const ASSET_BASE_URL = 'https://holo.example/app/'

describe('createCommandHandler', () => {
  let post: ReturnType<typeof vi.fn<(event: DetectorEvent) => void>>
  let detectPose: ReturnType<typeof vi.fn>
  let image: { close: ReturnType<typeof vi.fn> }

  beforeEach(() => {
    post = vi.fn<(event: DetectorEvent) => void>()
    image = { close: vi.fn() }
    detectPose = vi.fn().mockReturnValue({ worldLandmarks: [[{ x: 1, y: 2, z: 3, visibility: 0.9 }]] })
    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({ wasmLoaderPath: '', wasmBinaryPath: '' })
    vi.mocked(PoseLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo: detectPose,
    } as unknown as PoseLandmarker)
    vi.mocked(FaceLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo: vi.fn().mockReturnValue({
        faceBlendshapes: [{ categories: [{ categoryName: 'jawOpen', score: 0.4 }] }],
        facialTransformationMatrixes: [],
      }),
    } as unknown as FaceLandmarker)
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  function detectCommand(t: number) {
    return { type: 'detect' as const, image: image as unknown as ImageBitmap, t }
  }

  it('loads the self-hosted module runtime and model on the requested delegate', async () => {
    const handle = createCommandHandler(post)
    await handle({ type: 'load', kind: 'pose', delegate: 'CPU', assetBaseUrl: ASSET_BASE_URL })

    expect(FilesetResolver.forVisionTasks).toHaveBeenCalledWith('https://holo.example/app/wasm', true)
    expect(vi.mocked(PoseLandmarker.createFromOptions).mock.calls[0][1].baseOptions).toEqual({
      modelAssetPath: 'https://holo.example/app/models/pose_landmarker_lite.task',
      delegate: 'CPU',
    })
    expect(FaceLandmarker.createFromOptions).not.toHaveBeenCalled()
    expect(post).toHaveBeenCalledExactlyOnceWith({ type: 'ready' })
  })

  it('reports joints for a pose detection and frees the camera frame', async () => {
    const handle = createCommandHandler(post)
    await handle({ type: 'load', kind: 'pose', delegate: 'GPU', assetBaseUrl: ASSET_BASE_URL })
    await handle(detectCommand(12))

    expect(detectPose).toHaveBeenCalledWith(image, 12)
    expect(post).toHaveBeenLastCalledWith({
      type: 'detected',
      t: 12,
      detection: { nose: { x: 1, y: -2, z: -3, visibility: 0.9 } },
    })
    expect(image.close).toHaveBeenCalledTimes(1)
  })

  it('reports head and blendshapes for a face detection', async () => {
    const handle = createCommandHandler(post)
    await handle({ type: 'load', kind: 'face', delegate: 'GPU', assetBaseUrl: ASSET_BASE_URL })
    await handle(detectCommand(12))

    expect(post).toHaveBeenLastCalledWith({
      type: 'detected',
      t: 12,
      detection: { head: [0, 0, 0, 1], face: { jawOpen: 0.4 } },
    })
  })

  it('reports a load failure', async () => {
    vi.mocked(FilesetResolver.forVisionTasks).mockRejectedValue(new Error('WASM load failed'))
    await createCommandHandler(post)({
      type: 'load',
      kind: 'pose',
      delegate: 'GPU',
      assetBaseUrl: ASSET_BASE_URL,
    })

    expect(post).toHaveBeenCalledExactlyOnceWith({ type: 'load-failed', message: 'WASM load failed' })
  })

  it('reports a detector that throws, and still frees the camera frame', async () => {
    const handle = createCommandHandler(post)
    await handle({ type: 'load', kind: 'pose', delegate: 'GPU', assetBaseUrl: ASSET_BASE_URL })
    detectPose.mockImplementation(() => {
      throw new Error('GPU context lost')
    })
    await handle(detectCommand(1))

    expect(post).toHaveBeenLastCalledWith({ type: 'detect-failed', message: 'GPU context lost' })
    expect(image.close).toHaveBeenCalledTimes(1)
  })
})
