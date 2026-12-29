export interface HangUpButtonProps {
  onHangUp: () => void
}

export function HangUpButton({ onHangUp }: HangUpButtonProps) {
  return (
    <button type="button" className="hang-up-button" onClick={onHangUp}>
      Hang up
    </button>
  )
}
