import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RemoteAudio } from './RemoteAudio'

const stream = {} as MediaStream

describe('RemoteAudio', () => {
  let play: ReturnType<typeof vi.fn<() => Promise<void>>>

  beforeEach(() => {
    play = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    // jsdom has no media playback.
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('plays the stream once there is one', () => {
    const { container, rerender } = render(<RemoteAudio stream={null} />)
    expect(play).not.toHaveBeenCalled()

    rerender(<RemoteAudio stream={stream} />)
    expect(container.querySelector('audio')?.srcObject).toBe(stream)
    expect(play).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('offers a tap to start when the browser blocks sound, and hides it once playing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
    render(<RemoteAudio stream={stream} />)

    fireEvent.click(await screen.findByText('Tap to hear the other person'))

    expect(play).toHaveBeenCalledTimes(2)
    await waitFor(() => {
      expect(screen.queryByRole('button')).toBeNull()
    })
  })

  it('ignores the result of an attempt whose stream has been replaced', async () => {
    let rejectFirst: (error: Error) => void = () => {}
    play.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectFirst = reject
      }),
    )
    const { rerender } = render(<RemoteAudio stream={stream} />)
    rerender(<RemoteAudio stream={{} as MediaStream} />)

    await act(async () => {
      rejectFirst(new DOMException('replaced', 'AbortError'))
      await Promise.resolve()
    })
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('lets go of the stream on unmount', () => {
    const { container, unmount } = render(<RemoteAudio stream={stream} />)
    const audio = container.querySelector('audio')
    unmount()
    expect(audio?.srcObject).toBeNull()
  })
})
