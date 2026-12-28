import { useEffect, useRef, useState } from 'react'

export interface RemoteAudioProps {
  stream: MediaStream | null
}

// Plays the other person's voice. Browsers, phones especially, can refuse
// to start sound until the user taps something, so any failure shows a
// button to try again (the tap is what unlocks it) instead of leaving the
// call silent.
export function RemoteAudio({ stream }: RemoteAudioProps) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [blocked, setBlocked] = useState(false)

  function play(audio: HTMLAudioElement): void {
    const startedWith = audio.srcObject
    // The result can arrive after the stream was replaced or the call ended;
    // only the stream that is attached now decides whether to show the button.
    const isCurrent = () => audio.srcObject === startedWith
    audio.play().then(
      () => {
        if (isCurrent()) setBlocked(false)
      },
      (error: unknown) => {
        if (!isCurrent()) return
        console.warn("[call] could not play the other person's voice", error)
        setBlocked(true)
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
