import { getSignallingHttpUrl } from './signallingUrl'

export interface IceConfig {
  iceServers: RTCIceServer[]
}

// A public STUN server, matching the signalling server's own default (see
// server/app/ice_config.py), used if /ice-config can't be reached or
// returns something we don't recognise.
const FALLBACK_ICE_CONFIG: IceConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isIceServer(value: unknown): value is RTCIceServer {
  if (!isRecord(value)) return false
  const { urls } = value
  if (typeof urls === 'string') return true
  return Array.isArray(urls) && urls.every((url) => typeof url === 'string')
}

export function parseIceConfig(data: unknown): IceConfig | null {
  if (!isRecord(data) || !Array.isArray(data.iceServers)) return null
  if (!data.iceServers.every(isIceServer)) return null
  return { iceServers: data.iceServers }
}

// Validated the same as anything else received from the network
// (CLAUDE.md): falls back to a public STUN server rather than trusting an
// unexpected response shape.
export async function fetchIceConfig(): Promise<IceConfig> {
  try {
    const response = await fetch(`${getSignallingHttpUrl()}/ice-config`)
    if (!response.ok) return FALLBACK_ICE_CONFIG
    const data: unknown = await response.json()
    return parseIceConfig(data) ?? FALLBACK_ICE_CONFIG
  } catch {
    return FALLBACK_ICE_CONFIG
  }
}
