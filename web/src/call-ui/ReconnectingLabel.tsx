export interface ReconnectingLabelProps {
  show: boolean
}

export function ReconnectingLabel({ show }: ReconnectingLabelProps) {
  if (!show) return null
  // Takes the weak connection label's place, as the two never show together.
  return <p className="weak-connection-label weak-connection-label--theirs">Reconnecting</p>
}
