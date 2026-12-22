import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MuteButton } from './MuteButton'

afterEach(() => {
  cleanup()
})

describe('MuteButton', () => {
  it('offers to mute when not muted', () => {
    render(<MuteButton muted={false} onToggle={vi.fn()} />)
    expect(screen.getByText('Mute')).toBeInTheDocument()
  })

  it('offers to unmute when muted', () => {
    render(<MuteButton muted={true} onToggle={vi.fn()} />)
    expect(screen.getByText('Unmute')).toBeInTheDocument()
  })

  it('calls onToggle when clicked', () => {
    const onToggle = vi.fn()
    render(<MuteButton muted={false} onToggle={onToggle} />)

    fireEvent.click(screen.getByRole('button'))

    expect(onToggle).toHaveBeenCalledOnce()
  })
})
