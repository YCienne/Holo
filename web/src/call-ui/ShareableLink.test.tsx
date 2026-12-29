import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ShareableLink } from './ShareableLink'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  })
}

describe('ShareableLink', () => {
  it('shows the link in a read-only input', () => {
    stubClipboard(vi.fn().mockResolvedValue(undefined))
    render(<ShareableLink link="https://holo.example/?room=ABC123" />)

    expect(screen.getByDisplayValue('https://holo.example/?room=ABC123')).toBeInTheDocument()
  })

  it('copies the link and confirms once clicked', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stubClipboard(writeText)
    render(<ShareableLink link="https://holo.example/?room=ABC123" />)

    fireEvent.click(screen.getByText('Copy link'))

    expect(writeText).toHaveBeenCalledWith('https://holo.example/?room=ABC123')
    expect(await screen.findByText('Copied!')).toBeInTheDocument()
  })
})
