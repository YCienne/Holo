import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRoom } from '../connection'
import { HomeScreen } from './HomeScreen'

vi.mock('../connection', () => ({
  createRoom: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('HomeScreen', () => {
  it('creates a room and calls onStart with its code', async () => {
    vi.mocked(createRoom).mockResolvedValue({ code: 'ABC123' })
    const onStart = vi.fn()
    render(<HomeScreen onStart={onStart} />)

    fireEvent.click(screen.getByText('Start a call'))

    await waitFor(() => {
      expect(onStart).toHaveBeenCalledWith('ABC123')
    })
  })

  it('shows an error when the room cannot be created', async () => {
    vi.mocked(createRoom).mockRejectedValue(new Error('Could not create a room'))
    render(<HomeScreen onStart={vi.fn()} />)

    fireEvent.click(screen.getByText('Start a call'))

    expect(await screen.findByText('Could not create a room')).toBeInTheDocument()
  })
})
