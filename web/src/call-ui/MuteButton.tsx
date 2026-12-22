export interface MuteButtonProps {
  muted: boolean
  onToggle: () => void
}

export function MuteButton({ muted, onToggle }: MuteButtonProps) {
  return (
    <button type="button" className="mute-button" onClick={onToggle}>
      {muted ? 'Unmute' : 'Mute'}
    </button>
  )
}
