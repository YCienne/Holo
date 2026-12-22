import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { HologramPausedLabel } from './HologramPausedLabel'

afterEach(() => {
  cleanup()
})

describe('HologramPausedLabel', () => {
  it('shows the label when show is true', () => {
    render(<HologramPausedLabel show={true} />)
    expect(screen.getByText('Hologram paused')).toBeInTheDocument()
  })

  it('renders nothing when show is false', () => {
    render(<HologramPausedLabel show={false} />)
    expect(screen.queryByText('Hologram paused')).not.toBeInTheDocument()
  })
})
