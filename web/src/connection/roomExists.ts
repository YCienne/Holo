import { TOO_MANY_REQUESTS, getSignallingHttpUrl } from './signallingUrl'

// A sleeping server takes about a minute to wake up (README.md).
const LOOKUP_TIMEOUT_MS = 90_000

// Asks the signalling server whether there is a room with this code (GET
// /rooms/{code}). Throws if the server can't say, so that isn't mistaken for
// a wrong code.
export async function roomExists(code: string): Promise<boolean> {
  let response: Response
  try {
    response = await fetch(`${getSignallingHttpUrl()}/rooms/${encodeURIComponent(code)}`, {
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    })
  } catch {
    // The browser's own message ("Failed to fetch") wouldn't help anyone.
    throw new Error('Could not reach the server. Please try again.')
  }
  if (response.status === 404) return false
  if (response.status === 429) throw new Error(TOO_MANY_REQUESTS)
  if (!response.ok) throw new Error('Could not look up the code')
  return true
}
