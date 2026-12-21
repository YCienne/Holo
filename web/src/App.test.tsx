import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import App from './App.tsx'

function stubGetUserMedia(getUserMedia: typeof navigator.mediaDevices.getUserMedia) {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  })
}

afterEach(() => {
  // @ts-expect-error -- jsdom has no mediaDevices of its own to restore.
  delete navigator.mediaDevices
})

describe('App', () => {
  it('requests the camera and renders a preview once it is ready', async () => {
    const fakeStream = { getTracks: () => [] } as unknown as MediaStream
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream)
    stubGetUserMedia(getUserMedia)

    render(<App />)

    expect(await screen.findByText('Camera status: ready')).toBeInTheDocument()
    expect(getUserMedia).toHaveBeenCalledWith({ video: true })
  })

  it('shows the camera error when permission is denied', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(new Error('Permission denied'))
    stubGetUserMedia(getUserMedia)

    render(<App />)

    expect(await screen.findByText('Camera error: Permission denied')).toBeInTheDocument()
  })
})
