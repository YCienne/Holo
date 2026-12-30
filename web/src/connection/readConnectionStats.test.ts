import { describe, expect, it } from 'vitest'
import { readConnectionStats } from './readConnectionStats'

function report(...entries: Record<string, unknown>[]): RTCStatsReport {
  return new Map(entries.map((entry) => [entry.id, entry])) as unknown as RTCStatsReport
}

const otherPair = { id: 'P1', type: 'candidate-pair', state: 'succeeded', nominated: true, currentRoundTripTime: 0.9 }
const pairInUse = { id: 'P2', type: 'candidate-pair', state: 'succeeded', nominated: true, currentRoundTripTime: 0.12 }

describe('readConnectionStats', () => {
  it('reads the round-trip time of the pair the transport is using, in milliseconds', () => {
    const transport = { id: 'T', type: 'transport', selectedCandidatePairId: 'P2' }

    expect(readConnectionStats(report(otherPair, pairInUse, transport)).roundTripTimeMs).toBeCloseTo(120)
  })

  it('uses the pair marked as selected when there is no transport entry', () => {
    expect(readConnectionStats(report(otherPair, { ...pairInUse, selected: true })).roundTripTimeMs).toBeCloseTo(120)
  })

  it('falls back to a nominated pair that works', () => {
    const failedPair = { ...otherPair, state: 'failed' }

    expect(readConnectionStats(report(failedPair, pairInUse)).roundTripTimeMs).toBeCloseTo(120)
  })

  it("reads voice loss from the other side's report, not from what this side received", () => {
    const received = { id: 'I', type: 'inbound-rtp', kind: 'audio', fractionLost: 0.5 }
    const reported = { id: 'R', type: 'remote-inbound-rtp', kind: 'audio', fractionLost: 0.08 }

    expect(readConnectionStats(report(received, reported)).voicePacketLoss).toBe(0.08)
  })

  it('tells a relayed call from a direct one, whichever end uses the relay', () => {
    const pair = { ...pairInUse, localCandidateId: 'L', remoteCandidateId: 'M' }
    const relayedBetween = (localType: string, remoteType: string) =>
      readConnectionStats(
        report(
          pair,
          { id: 'L', type: 'local-candidate', candidateType: localType },
          { id: 'M', type: 'remote-candidate', candidateType: remoteType },
          { id: 'X', type: 'local-candidate', candidateType: 'relay' }, // gathered, not in use
        ),
      ).relayed

    expect(relayedBetween('host', 'srflx')).toBe(false)
    expect(relayedBetween('relay', 'srflx')).toBe(true)
    expect(relayedBetween('host', 'relay')).toBe(true)
  })

  it('keeps a real zero as zero', () => {
    const reported = { id: 'R', type: 'remote-inbound-rtp', kind: 'audio', fractionLost: 0 }

    expect(readConnectionStats(report(reported)).voicePacketLoss).toBe(0)
  })

  it('reports missing or unusable values as unknown, not zero', () => {
    const unknown = { roundTripTimeMs: null, voicePacketLoss: null, relayed: null }

    expect(readConnectionStats(report())).toEqual(unknown)
    expect(
      readConnectionStats(
        report(
          { ...pairInUse, currentRoundTripTime: undefined },
          { id: 'R', type: 'remote-inbound-rtp', kind: 'audio', fractionLost: Number.NaN },
        ),
      ),
    ).toEqual(unknown)
  })
})
