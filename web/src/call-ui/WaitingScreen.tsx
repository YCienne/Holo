import { ShareableLink } from './ShareableLink'

export interface WaitingScreenProps {
  code: string
  link: string
}

export function WaitingScreen({ code, link }: WaitingScreenProps) {
  return (
    <div className="waiting-screen">
      <p>Waiting for the other person to join...</p>
      <ShareableLink link={link} />
      <p>
        Or give them this code: <strong className="waiting-screen__code">{code}</strong>
      </p>
    </div>
  )
}
