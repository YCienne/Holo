import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { HangUpButton } from './HangUpButton'

afterEach(() => {
  cleanup()
})

describe('HangUpButton', () => {
  it('calls onHangUp when clicked', () => {
    const onHangUp = vi.fn()
    render(<HangUpButton onHangUp={onHangUp} />)

    fireEvent.click(screen.getByRole('button'))

    expect(onHangUp).toHaveBeenCalledOnce()
  })
})
