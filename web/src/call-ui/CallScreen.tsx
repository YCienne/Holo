import { useEffect, useRef, useState } from 'react'
import { AvatarScene } from '../avatar'
import {
  sendBye,
  useCall,
  useNetworkLadder,
  useReceivedBye,
  useReceivedHologramState,
  useReceivedQuality,
  useSendHologramState,
  useSendQuality,
} from '../connection'
import { useCamera, useMicrophone } from '../media'
import { useReceivedPoseFrame, useSendPoseFrame } from '../sync'
import { usePoseFrame } from '../tracking'
import { DelayReadout } from './DelayReadout'
import { FrameRateCounter } from './FrameRateCounter'
import { HangUpButton } from './HangUpButton'
import { HologramPausedLabel } from './HologramPausedLabel'
import { HologramToggle } from './HologramToggle'
import { MuteButton } from './MuteButton'
import { ReconnectingLabel } from './ReconnectingLabel'
import { RemoteAudio } from './RemoteAudio'
import { SelfPreview } from './SelfPreview'
import { useFrameRate } from './useFrameRate'
import { WaitingScreen } from './WaitingScreen'
import { WeakConnectionLabel } from './WeakConnectionLabel'

export interface CallScreenProps {
  code: string
  link: string
  onEnded: (reason: string) => void
  showDelay?: boolean
}

// Owns the whole live-call wiring: media, tracking, the peer connection,
// and sync in both directions. Each piece below is the same hook that
// already has its own unit tests; this component is what proves they fit
// together the way the call screen actually uses them.
export function CallScreen({ code, link, onEnded, showDelay = false }: CallScreenProps) {
  const camera = useCamera()
  const microphone = useMicrophone()
  const videoRef = useRef<HTMLVideoElement>(null)

  const [hologramOn, setHologramOn] = useState(true)
  const [muted, setMuted] = useState(false)

  const call = useCall(code, microphone.stream)
  const movementChannel = call.channels?.movement ?? null
  const controlChannel = call.channels?.control ?? null

  const tracking = usePoseFrame(videoRef, hologramOn && camera.status === 'ready')
  const quality = useNetworkLadder(call.stats, call.channels)
  useSendPoseFrame(movementChannel, tracking.frame, hologramOn, quality)
  const { frame: receivedFrame, getPoseFrame, getPlaybackWait } = useReceivedPoseFrame(movementChannel)
  const fps = useFrameRate(receivedFrame?.seq ?? null)

  useSendHologramState(controlChannel, hologramOn)
  const peerHologramOn = useReceivedHologramState(controlChannel) === 'on'
  useSendQuality(controlChannel, quality)
  const peerQuality = useReceivedQuality(controlChannel)
  const peerHungUp = useReceivedBye(controlChannel)

  useEffect(() => {
    microphone.stream?.getAudioTracks().forEach((track) => {
      track.enabled = !muted
    })
  }, [microphone.stream, muted])

  useEffect(() => {
    if (peerHungUp) onEnded('The other person ended the call')
  }, [peerHungUp, onEnded])

  useEffect(() => {
    if (call.status === 'room-full') onEnded('This room already has two people in it')
    else if (call.status === 'error') onEnded(call.error ?? 'Something went wrong')
    else if (call.status === 'ended') onEnded('The call ended')
  }, [call.status, call.error, onEnded])

  function handleHangUp(): void {
    sendBye(controlChannel)
    onEnded('You ended the call')
  }

  function toggleHologram(): void {
    setHologramOn((on) => !on)
  }

  function toggleMute(): void {
    setMuted((value) => !value)
  }

  // The weak connection labels describe the connection that was lost.
  const reconnecting = call.status === 'reconnecting'

  const errorMessage = camera.error ?? microphone.error ?? tracking.error

  if (call.status === 'error' || call.status === 'room-full' || call.status === 'ended') {
    // onEnded (above) is about to swap this screen out; render nothing
    // for this one extra frame instead of a flash of the call UI.
    return null
  }

  if (call.status === 'connecting' || call.status === 'waiting-for-peer') {
    return (
      <div className="call-screen">
        {errorMessage && <p className="call-screen__error">{errorMessage}</p>}
        <WaitingScreen code={code} link={link} />
      </div>
    )
  }

  return (
    <div className="call-screen">
      {errorMessage && <p className="call-screen__error">{errorMessage}</p>}
      {/* Until the first frame, not just until the models have loaded: the
          first detection also has to prepare the GPU, which can take as long
          as the download. */}
      {hologramOn && !errorMessage && !tracking.frame && (
        <p>Getting your avatar ready. The first time can take a minute or two.</p>
      )}
      <AvatarScene getPoseFrame={getPoseFrame} />
      <RemoteAudio stream={call.remoteAudio} />
      <HologramPausedLabel show={!peerHologramOn} />
      <ReconnectingLabel show={reconnecting} />
      <WeakConnectionLabel whose="theirs" show={!reconnecting && peerQuality === 'frozen'} />
      <WeakConnectionLabel whose="yours" show={!reconnecting && quality === 'frozen'} />
      <FrameRateCounter fps={fps} />
      {showDelay && <DelayReadout ownFrame={tracking.frame} stats={call.stats} getPlaybackWait={getPlaybackWait} />}
      <SelfPreview videoRef={videoRef} stream={camera.stream} />
      <div className="call-screen__controls">
        <HologramToggle on={hologramOn} onToggle={toggleHologram} />
        <MuteButton muted={muted} onToggle={toggleMute} />
        <HangUpButton onHangUp={handleHangUp} />
      </div>
    </div>
  )
}
