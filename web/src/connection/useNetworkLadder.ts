import { useState } from 'react'
import type { QualityLevel } from '../shared'
import { INITIAL_LADDER_STATE, advanceLadder } from './networkLadder'
import type { ConnectionStats } from './readConnectionStats'

// This side's step on the weak network ladder, advanced once per stats
// reading. `connection` is anything that identifies the current connection:
// when it changes, the ladder starts again from normal.
export function useNetworkLadder(stats: ConnectionStats | null, connection: unknown): QualityLevel {
  const [ladder, setLadder] = useState(INITIAL_LADDER_STATE)
  // Every reading is a new object, so comparing identity counts each one
  // exactly once however often the screen renders. Adjusting state during
  // render, rather than in an effect, is the pattern used by the other hooks
  // here (see useReceivedHologramState).
  const [countedStats, setCountedStats] = useState<ConnectionStats | null>(null)
  const [trackedConnection, setTrackedConnection] = useState(connection)

  if (connection !== trackedConnection) {
    setTrackedConnection(connection)
    setCountedStats(stats)
    setLadder(INITIAL_LADDER_STATE)
  } else if (stats !== countedStats) {
    setCountedStats(stats)
    setLadder(advanceLadder(ladder, stats))
  }

  return ladder.level
}
