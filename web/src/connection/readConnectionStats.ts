// Null means "not known yet", which is different from zero: a call that
// has only just connected must not look like one with a perfect network.
export interface ConnectionStats {
  roundTripTimeMs: number | null
  // Share of this side's recent voice packets that never reached the other
  // person, from 0 to 1.
  voicePacketLoss: number | null
  // Whether the call goes through a TURN relay at either end.
  relayed: boolean | null
}

type StatsEntry = Record<string, unknown>

function isStatsEntry(value: unknown): value is StatsEntry {
  return typeof value === 'object' && value !== null
}

function readNumber(entry: StatsEntry | undefined, key: string): number | null {
  const value = entry?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

// ICE tests many address pairs and keeps their stats, so the report holds
// several round-trip times. Only the pair carrying the call matters.
function findPairInUse(entries: StatsEntry[]): StatsEntry | undefined {
  const pairs = entries.filter((entry) => entry.type === 'candidate-pair')

  const transport = entries.find(
    (entry) => entry.type === 'transport' && typeof entry.selectedCandidatePairId === 'string',
  )
  if (transport) return pairs.find((pair) => pair.id === transport.selectedCandidatePairId)

  // Not every browser reports the transport. Firefox marks the pair itself
  // as `selected`; failing that, a nominated pair that works is the one.
  return (
    pairs.find((pair) => pair.selected === true) ??
    pairs.find((pair) => pair.nominated === true && pair.state === 'succeeded')
  )
}

function readRelayed(entries: StatsEntry[], pair: StatsEntry | undefined): boolean | null {
  const ends = entries.filter(
    (entry) =>
      (entry.type === 'local-candidate' && entry.id === pair?.localCandidateId) ||
      (entry.type === 'remote-candidate' && entry.id === pair?.remoteCandidateId),
  )
  if (ends.some((end) => end.candidateType === 'relay')) return true
  return ends.length === 2 ? false : null
}

// Picks what the weak network ladder and the delay readout need out of a
// WebRTC stats report.
export function readConnectionStats(report: RTCStatsReport): ConnectionStats {
  const entries: StatsEntry[] = []
  report.forEach((entry: unknown) => {
    if (isStatsEntry(entry)) entries.push(entry)
  })

  const pairInUse = findPairInUse(entries)
  const roundTripTimeSeconds = readNumber(pairInUse, 'currentRoundTripTime')

  // `remote-inbound-rtp` is the other browser's report on what it received
  // from us. We want that rather than the loss on what we receive, because
  // what each side can do about a weak network is send less.
  const voiceReport = entries.find((entry) => entry.type === 'remote-inbound-rtp' && entry.kind === 'audio')

  return {
    roundTripTimeMs: roundTripTimeSeconds === null ? null : roundTripTimeSeconds * 1000,
    voicePacketLoss: readNumber(voiceReport, 'fractionLost'),
    relayed: readRelayed(entries, pairInUse),
  }
}
