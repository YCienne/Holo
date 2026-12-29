import { useEffect, useState } from 'react'
import type { PeerConnection } from './createPeerConnection'
import type { ConnectionStats } from './readConnectionStats'

export const STATS_INTERVAL_MS = 1000

// Reads the connection's stats every second while there is a connection to
// read. Pass null when there isn't one: reading stops and the result is
// null, so an old reading can't be mistaken for a current one.
export function useConnectionStats(peerConnection: PeerConnection | null): ConnectionStats | null {
  // Kept together with the connection it came from, so a reading from a
  // previous connection is never returned, not even for one render.
  const [reading, setReading] = useState<{ connection: PeerConnection; stats: ConnectionStats | null } | null>(null)

  useEffect(() => {
    if (!peerConnection) return
    const connection = peerConnection

    let stopped = false
    let warned = false
    let timer: ReturnType<typeof setTimeout> | undefined

    // Each read schedules the next one only when it finishes, so slow reads
    // on a struggling device can't pile up the way they could on a fixed
    // interval.
    async function read(): Promise<void> {
      let latest: ConnectionStats | null = null
      try {
        latest = await connection.readStats()
      } catch (error) {
        // A failed read means "unknown" for this second; the call itself is
        // unaffected, so carry on and try again. Logged once, not every
        // second, as the weak network steps can't work without these.
        if (!warned) console.warn('[connection] could not read connection stats', error)
        warned = true
      }
      // `stopped` can change while the read is in progress.
      if (stopped) return
      setReading({ connection, stats: latest })
      timer = setTimeout(() => void read(), STATS_INTERVAL_MS)
    }

    void read()

    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [peerConnection])

  return reading !== null && reading.connection === peerConnection ? reading.stats : null
}
