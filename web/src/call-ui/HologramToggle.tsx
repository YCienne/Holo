export interface HologramToggleProps {
  on: boolean
  onToggle: () => void
}

export function HologramToggle({ on, onToggle }: HologramToggleProps) {
  return (
    <button type="button" className="hologram-toggle" onClick={onToggle}>
      {on ? 'Turn hologram off' : 'Turn hologram on'}
    </button>
  )
}
