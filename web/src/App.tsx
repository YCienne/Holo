import { useState } from 'react'
import { CallEndedScreen, CallScreen, HomeScreen } from './call-ui'
import SoloTrackingDemo from './SoloTrackingDemo'
import './App.css'

type Screen =
  | { kind: 'home' }
  | { kind: 'solo-demo' }
  | { kind: 'call'; code: string }
  | { kind: 'ended'; reason: string }

function roomCodeFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('room')
}

function isSoloDemoUrl(): boolean {
  return new URLSearchParams(window.location.search).get('mode') === 'solo'
}

// A shareable link just encodes the room code in the URL -- no router
// needed for a single-page app with this few states.
function linkForRoom(code: string): string {
  const url = new URL(window.location.href)
  url.search = `?room=${code}`
  return url.toString()
}

function initialScreen(): Screen {
  const code = roomCodeFromUrl()
  if (code) return { kind: 'call', code }
  if (isSoloDemoUrl()) return { kind: 'solo-demo' }
  return { kind: 'home' }
}

function App() {
  const [screen, setScreen] = useState<Screen>(initialScreen)

  function startCall(code: string): void {
    window.history.pushState(null, '', linkForRoom(code))
    setScreen({ kind: 'call', code })
  }

  function endCall(reason: string): void {
    setScreen({ kind: 'ended', reason })
  }

  function goHome(): void {
    window.history.pushState(null, '', window.location.pathname)
    setScreen({ kind: 'home' })
  }

  if (screen.kind === 'solo-demo') {
    return <SoloTrackingDemo />
  }

  if (screen.kind === 'call') {
    return <CallScreen code={screen.code} link={linkForRoom(screen.code)} onEnded={endCall} />
  }

  if (screen.kind === 'ended') {
    return <CallEndedScreen reason={screen.reason} onGoHome={goHome} />
  }

  return (
    <>
      <HomeScreen onStart={startCall} />
      <p>
        <a href="?mode=solo">Open the solo tracking demo</a>
      </p>
    </>
  )
}

export default App
