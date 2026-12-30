import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PoseFrame } from '../shared'
import { DelayReadout } from './DelayReadout'

function frame(seq: number, t: number): PoseFrame {
  return { seq, t, head: [0, 0, 0, 1], face: {}, joints: {} }
}

function valueOf(label: string): string | null {
  return screen.getByText(label).nextElementSibling?.textContent ?? null
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('DelayReadout', () => {
  it('shows the average tracking delay, half the round trip and the playback wait', () => {
    const now = vi.spyOn(performance, 'now')
    const stats = { roundTripTimeMs: 90, voicePacketLoss: 0, relayed: true }
    const wait = () => 71.6

    now.mockReturnValue(1050)
    const { rerender } = render(<DelayReadout ownFrame={frame(0, 1000)} stats={stats} getPlaybackWait={wait} />)
    now.mockReturnValue(1170)
    rerender(<DelayReadout ownFrame={frame(1, 1100)} stats={stats} getPlaybackWait={wait} />)
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(valueOf('My tracking')).toBe('60 ms')
    expect(valueOf('Network, one way')).toBe('45 ms (through the relay)')
    expect(valueOf('My playback wait')).toBe('72 ms')
  })

  it('says what it does not know, and forgets old tracking when the hologram goes off', () => {
    const { rerender } = render(<DelayReadout ownFrame={frame(0, 0)} stats={null} getPlaybackWait={() => null} />)
    rerender(<DelayReadout ownFrame={null} stats={null} getPlaybackWait={() => null} />)
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(valueOf('My tracking')).toBe('unknown')
    expect(valueOf('Network, one way')).toBe('unknown (route unknown)')
    expect(valueOf('My playback wait')).toBe('unknown')
  })
})
