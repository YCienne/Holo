import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { WaitingScreen } from './WaitingScreen'

afterEach(() => {
  cleanup()
})

describe('WaitingScreen', () => {
  it('shows a waiting message and the shareable link', () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    })

    render(<WaitingScreen link="https://holo.example/?room=ABC123" />)

    expect(screen.getByText('Waiting for the other person to join...')).toBeInTheDocument()
    expect(screen.getByDisplayValue('https://holo.example/?room=ABC123')).toBeInTheDocument()
  })
})
