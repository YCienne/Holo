import { useState } from 'react'
import { createRoom } from '../connection'

export interface HomeScreenProps {
  onStart: (code: string) => void
}

export function HomeScreen({ onStart }: HomeScreenProps) {
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function handleStart(): void {
    setStarting(true)
    setError(null)
    createRoom()
      .then((room) => {
        onStart(room.code)
      })
      .catch((startError: unknown) => {
        setStarting(false)
        setError(startError instanceof Error ? startError.message : 'Could not start a call')
      })
  }

  return (
    <div className="home-screen">
      <h1>Holo</h1>
      <p>Start a call, then share the link with the other person.</p>
      <button type="button" onClick={handleStart} disabled={starting}>
        {starting ? 'Starting...' : 'Start a call'}
      </button>
      {error && <p className="home-screen__error">{error}</p>}
    </div>
  )
}
