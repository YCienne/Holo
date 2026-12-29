export interface FrameRateCounterProps {
  fps: number
}

export function FrameRateCounter({ fps }: FrameRateCounterProps) {
  return <p className="frame-rate-counter">{fps} fps</p>
}
