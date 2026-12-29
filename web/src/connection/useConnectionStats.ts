import { useEffect, useState } from 'react'
import type { PeerConnection } from './createPeerConnection'
import type { ConnectionStats } from './readConnectionStats'

export const STATS_INTERVAL_MS = 1000

// Reads the connection's stats every second while there is a connection to
// read. Pass null when there isn't one: reading stops and the last values
// are cleared, so an old reading can't be mistaken for a current one.
export function useConnectionStats(peerConnection: PeerConnection | null): ConnectionStats | null {
  const [stats, setStats] = useState<ConnectionStats | null>(null)

  useEffect(() => {
    if (!peerConnection) return
    const connection = peerConnection

    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined

    // Each read schedules the next one only when it finishes, so slow reads
    // on a struggling device can't pile up the way they could on a fixed
    // interval.
    async function read(): Promise<void> {
      let latest: ConnectionStats | null = null
      try {
        latest = await connection.readStats()
      } catch {
        // A failed read means "unknown" for this second; the call itself is
        // unaffected, so carry on and try again.
      }
      // `stopped` can change while the read is in progress.
      if (stopped) return
      setStats(latest)
      timer = setTimeout(() => void read(), STATS_INTERVAL_MS)
    }

    void read()

    return () => {
      stopped = true
      clearTimeout(timer)
      setStats(null)
    }
  }, [peerConnection])

  return stats
}
