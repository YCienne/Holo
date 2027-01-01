import { getSignallingHttpUrl } from './signallingUrl'

// Asks the signalling server whether there is a room with this code (GET
// /rooms/{code}). Throws if the server can't say, so that isn't mistaken for
// a wrong code.
export async function roomExists(code: string): Promise<boolean> {
  const response = await fetch(`${getSignallingHttpUrl()}/rooms/${encodeURIComponent(code)}`)
  if (response.status === 404) return false
  if (!response.ok) throw new Error('Could not look up the code')
  return true
}
