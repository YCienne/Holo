import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { HologramToggle } from './HologramToggle'

afterEach(() => {
  cleanup()
})

describe('HologramToggle', () => {
  it('offers to turn the hologram off when it is on', () => {
    render(<HologramToggle on={true} onToggle={vi.fn()} />)
    expect(screen.getByText('Turn hologram off')).toBeInTheDocument()
  })

  it('offers to turn the hologram on when it is off', () => {
    render(<HologramToggle on={false} onToggle={vi.fn()} />)
    expect(screen.getByText('Turn hologram on')).toBeInTheDocument()
  })

  it('calls onToggle when clicked', () => {
    const onToggle = vi.fn()
    render(<HologramToggle on={true} onToggle={onToggle} />)

    fireEvent.click(screen.getByRole('button'))

    expect(onToggle).toHaveBeenCalledOnce()
  })
})
