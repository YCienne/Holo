import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRoom, roomExists } from '../connection'
import { HomeScreen } from './HomeScreen'

vi.mock('../connection', async () => ({
  ...(await vi.importActual<typeof import('../connection')>('../connection')),
  createRoom: vi.fn(),
  roomExists: vi.fn(),
}))

function join(typed: string): void {
  fireEvent.change(screen.getByLabelText('Or join with a code'), { target: { value: typed } })
  fireEvent.click(screen.getByText('Join'))
}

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

  it('joins a call by its code, however it was typed', async () => {
    vi.mocked(roomExists).mockResolvedValue(true)
    const onStart = vi.fn()
    render(<HomeScreen onStart={onStart} />)

    join('k7q 29m')
    // So what is in the box is always the call being joined.
    expect(screen.getByLabelText('Or join with a code')).toHaveAttribute('readonly')

    await waitFor(() => {
      expect(onStart).toHaveBeenCalledExactlyOnceWith('K7Q29M')
    })
    expect(createRoom).not.toHaveBeenCalled()
  })

  it('explains a code that cannot be right, without asking the server', () => {
    render(<HomeScreen onStart={vi.fn()} />)

    join('K7Q')

    expect(screen.getByRole('alert')).toHaveTextContent('That code doesn’t look right')
    expect(roomExists).not.toHaveBeenCalled()
  })

  it('stays here when there is no call with that code, ready to try again', async () => {
    vi.mocked(roomExists).mockResolvedValue(false)
    const onStart = vi.fn()
    render(<HomeScreen onStart={onStart} />)

    join('K7Q29M')

    expect(await screen.findByText(/There is no call with that code/)).toBeInTheDocument()
    expect(onStart).not.toHaveBeenCalled()
    expect(screen.getByText('Join')).toBeEnabled()
  })

  it('shows an error when the server cannot look up the code', async () => {
    vi.mocked(roomExists).mockRejectedValue(new Error('Could not look up the code'))
    render(<HomeScreen onStart={vi.fn()} />)

    join('K7Q29M')

    expect(await screen.findByText('Could not look up the code')).toBeInTheDocument()
  })
})
