const DEFAULT_SIGNALLING_URL = 'http://localhost:8000'

export function getSignallingHttpUrl(): string {
  return import.meta.env.VITE_SIGNALLING_URL ?? DEFAULT_SIGNALLING_URL
}

// Derives the WebSocket URL from the same configured base, so there is
// only one signalling-server address to set.
export function getSignallingWebSocketUrl(code: string): string {
  const wsBase = getSignallingHttpUrl().replace(/^http/, 'ws')
  return `${wsBase}/ws/${code}`
}
