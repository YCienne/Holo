import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CallEndedScreen } from './CallEndedScreen'

afterEach(() => {
  cleanup()
})

describe('CallEndedScreen', () => {
  it('shows the reason the call ended', () => {
    render(<CallEndedScreen reason="You ended the call" onGoHome={vi.fn()} />)
    expect(screen.getByText('You ended the call')).toBeInTheDocument()
  })

  it('calls onGoHome when clicked', () => {
    const onGoHome = vi.fn()
    render(<CallEndedScreen reason="You ended the call" onGoHome={onGoHome} />)

    fireEvent.click(screen.getByText('Back to home'))

    expect(onGoHome).toHaveBeenCalledOnce()
  })
})
