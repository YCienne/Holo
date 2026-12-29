export interface WeakConnectionLabelProps {
  // Whose connection the label is about: the other person's explains why
  // their avatar is still, and yours tells you that they can't see you move.
  whose: 'theirs' | 'yours'
  show: boolean
}

export function WeakConnectionLabel({ whose, show }: WeakConnectionLabelProps) {
  if (!show) return null
  return (
    <p className={`weak-connection-label weak-connection-label--${whose}`}>
      {whose === 'yours' ? 'Your connection is weak' : 'Weak connection'}
    </p>
  )
}
