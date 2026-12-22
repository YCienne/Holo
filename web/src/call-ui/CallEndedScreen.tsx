export interface CallEndedScreenProps {
  reason: string
  onGoHome: () => void
}

export function CallEndedScreen({ reason, onGoHome }: CallEndedScreenProps) {
  return (
    <div className="call-ended-screen">
      <h1>Call ended</h1>
      <p>{reason}</p>
      <button type="button" onClick={onGoHome}>
        Back to home
      </button>
    </div>
  )
}
