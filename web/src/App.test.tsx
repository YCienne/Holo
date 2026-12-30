import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import App from './App.tsx'

// App's own job is picking which top-level screen to show and wiring the
// URL to it. Each of these screens already has its own tests for what it
// actually does, so they're stubbed out here to keep this file about
// routing, not re-testing camera/tracking/connection wiring.
vi.mock('./SoloTrackingDemo', () => ({
  default: () => <p>solo demo</p>,
}))

vi.mock('./call-ui', () => ({
  HomeScreen: ({ onStart }: { onStart: (code: string) => void }) => (
    <button
      type="button"
      onClick={() => {
        onStart('ABC123')
      }}
    >
      start
    </button>
  ),
  CallScreen: ({
    code,
    link,
    onEnded,
    showDelay,
  }: {
    code: string
    link: string
    onEnded: (reason: string) => void
    showDelay: boolean
  }) => (
    <div>
      <p>call screen for {code}</p>
      <p>{link}</p>
      {showDelay && <p>delay readout</p>}
      <button
        type="button"
        onClick={() => {
          onEnded('test reason')
        }}
      >
        end
      </button>
    </div>
  ),
  CallEndedScreen: ({ reason, onGoHome }: { reason: string; onGoHome: () => void }) => (
    <div>
      <p>ended: {reason}</p>
      <button type="button" onClick={onGoHome}>
        home
      </button>
    </div>
  ),
}))

function setUrl(search: string): void {
  window.history.pushState(null, '', `/${search}`)
}

afterEach(() => {
  cleanup()
  setUrl('')
})

describe('App', () => {
  it('shows the home screen by default', () => {
    render(<App />)
    expect(screen.getByText('start')).toBeInTheDocument()
  })

  it('shows the delay readout only when asked to, and leaves it out of the shared link', () => {
    setUrl('?debug')
    render(<App />)
    fireEvent.click(screen.getByText('start'))
    expect(screen.getByText('delay readout')).toBeInTheDocument()
    expect(screen.getByText(/room=ABC123$/)).toBeInTheDocument()
    cleanup()

    setUrl('?room=ABC123')
    render(<App />)
    expect(screen.queryByText('delay readout')).toBeNull()
  })

  it('shows the solo demo when ?mode=solo is in the URL', () => {
    setUrl('?mode=solo')
    render(<App />)
    expect(screen.getByText('solo demo')).toBeInTheDocument()
  })

  it('shows the call screen directly when a room code is in the URL', () => {
    setUrl('?room=ABC123')
    render(<App />)
    expect(screen.getByText('call screen for ABC123')).toBeInTheDocument()
  })

  it('moves from home to the call screen when a call is started, and updates the URL', () => {
    render(<App />)
    fireEvent.click(screen.getByText('start'))

    expect(screen.getByText('call screen for ABC123')).toBeInTheDocument()
    expect(window.location.search).toBe('?room=ABC123')
  })

  it('moves to the ended screen when the call screen reports it ended', () => {
    setUrl('?room=ABC123')
    render(<App />)
    fireEvent.click(screen.getByText('end'))

    expect(screen.getByText('ended: test reason')).toBeInTheDocument()
  })

  it('goes back to home and clears the room code from the URL', () => {
    setUrl('?room=ABC123')
    render(<App />)
    fireEvent.click(screen.getByText('end'))
    fireEvent.click(screen.getByText('home'))

    expect(screen.getByText('start')).toBeInTheDocument()
    expect(window.location.search).toBe('')
  })
})
