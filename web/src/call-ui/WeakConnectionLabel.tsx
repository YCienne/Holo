export interface WeakConnectionLabelProps {
  show: boolean
}

export function WeakConnectionLabel({ show }: WeakConnectionLabelProps) {
  if (!show) return null
  return <p className="weak-connection-label">Weak connection</p>
}
