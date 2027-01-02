import { TOO_MANY_REQUESTS, getSignallingHttpUrl } from './signallingUrl'

export interface CreatedRoom {
  code: string
}

function isCreatedRoom(data: unknown): data is CreatedRoom {
  return (
    typeof data === 'object' &&
    data !== null &&
    typeof (data as { code?: unknown }).code === 'string'
  )
}

// Asks the signalling server for a new room code (POST /rooms). Throws if
// the server can't be reached or returns something unexpected, so the
// home screen can show a real error instead of silently doing nothing.
export async function createRoom(): Promise<CreatedRoom> {
  const response = await fetch(`${getSignallingHttpUrl()}/rooms`, { method: 'POST' })
  if (response.status === 429) throw new Error(TOO_MANY_REQUESTS)
  if (!response.ok) throw new Error('Could not create a room')
  const data: unknown = await response.json()
  if (!isCreatedRoom(data)) throw new Error('Unexpected response creating a room')
  return data
}
