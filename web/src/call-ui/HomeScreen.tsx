import { useState } from 'react'
import type { SyntheticEvent } from 'react'
import { createRoom, parseRoomCode, roomExists } from '../connection'

export interface HomeScreenProps {
  onStart: (code: string) => void
}

export function HomeScreen({ onStart }: HomeScreenProps) {
  const [busy, setBusy] = useState<'starting' | 'joining' | null>(null)
  const [typedCode, setTypedCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  function fail(message: string): void {
    setBusy(null)
    setError(message)
  }

  function handleStart(): void {
    setBusy('starting')
    setError(null)
    createRoom()
      .then((room) => {
        onStart(room.code)
      })
      .catch((startError: unknown) => {
        fail(startError instanceof Error ? startError.message : 'Could not start a call')
      })
  }

  // Looks the code up first, so a typing mistake can be corrected here
  // instead of ending the call before it has begun.
  function handleJoin(event: SyntheticEvent): void {
    event.preventDefault()
    const code = parseRoomCode(typedCode)
    if (!code) {
      setError('That code doesn’t look right. It has 6 letters and numbers.')
      return
    }

    setBusy('joining')
    setError(null)
    roomExists(code)
      .then((exists) => {
        if (exists) onStart(code)
        else fail('There is no call with that code. Check it with the other person.')
      })
      .catch((joinError: unknown) => {
        fail(joinError instanceof Error ? joinError.message : 'Could not look up the code')
      })
  }

  return (
    <div className="home-screen">
      <h1>Holo</h1>
      <p>Start a call, then share the link or code with the other person.</p>
      <button type="button" onClick={handleStart} disabled={busy !== null}>
        {busy === 'starting' ? 'Starting...' : 'Start a call'}
      </button>
      <form className="home-screen__join" onSubmit={handleJoin}>
        <label htmlFor="room-code">Or join with a code</label>
        <div className="home-screen__join-row">
          <input
            id="room-code"
            className="home-screen__code"
            value={typedCode}
            onChange={(event) => {
              setTypedCode(event.target.value)
            }}
            readOnly={busy !== null}
            placeholder="K7Q29M"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
          />
          <button type="submit" disabled={busy !== null}>
            {busy === 'joining' ? 'Joining...' : 'Join'}
          </button>
        </div>
      </form>
      {error && (
        <p className="home-screen__error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
