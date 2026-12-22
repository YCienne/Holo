export interface HologramPausedLabelProps {
  show: boolean
}

export function HologramPausedLabel({ show }: HologramPausedLabelProps) {
  if (!show) return null
  return <p className="hologram-paused-label">Hologram paused</p>
}
