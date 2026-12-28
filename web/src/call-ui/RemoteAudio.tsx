import { useEffect, useRef, useState } from 'react'

export interface RemoteAudioProps {
  stream: MediaStream | null
}

// Plays the other person's voice. Browsers, phones especially, can refuse
// to start sound until the user taps something, so a refusal shows a
// button (the tap is what unlocks it) instead of leaving the call silent.
export function RemoteAudio({ stream }: RemoteAudioProps) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [blocked, setBlocked] = useState(false)

  function play(audio: HTMLAudioElement): void {
    audio.play().then(
      () => {
        setBlocked(false)
      },
      (error: unknown) => {
        // Other failures (AbortError, when the stream is replaced or the
        // call ends mid-start) are not something a tap would solve.
        if (error instanceof DOMException && error.name === 'NotAllowedError') setBlocked(true)
      },
    )
  }

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !stream) return
    audio.srcObject = stream
    play(audio)
    return () => {
      audio.srcObject = null
    }
  }, [stream])

  return (
    <>
      <audio ref={audioRef} />
      {blocked && (
        <button
          type="button"
          className="remote-audio__unblock"
          onClick={() => {
            if (audioRef.current) play(audioRef.current)
          }}
        >
          Tap to hear the other person
        </button>
      )}
    </>
  )
}
