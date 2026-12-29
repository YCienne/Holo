import { ShareableLink } from './ShareableLink'

export interface WaitingScreenProps {
  link: string
}

export function WaitingScreen({ link }: WaitingScreenProps) {
  return (
    <div className="waiting-screen">
      <p>Waiting for the other person to join...</p>
      <ShareableLink link={link} />
    </div>
  )
}
