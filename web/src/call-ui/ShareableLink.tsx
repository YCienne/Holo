import { useState } from 'react'

export interface ShareableLinkProps {
  link: string
}

// Lets the person waiting for their peer copy the room's link to send it
// to them, without needing them to read and retype a room code.
export function ShareableLink({ link }: ShareableLinkProps) {
  const [copied, setCopied] = useState(false)

  function handleCopy(): void {
    navigator.clipboard
      .writeText(link)
      .then(() => {
        setCopied(true)
      })
      .catch(() => {
        setCopied(false)
      })
  }

  return (
    <div className="shareable-link">
      <input className="shareable-link__input" readOnly value={link} />
      <button type="button" className="shareable-link__copy" onClick={handleCopy}>
        {copied ? 'Copied!' : 'Copy link'}
      </button>
    </div>
  )
}
