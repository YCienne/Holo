// A minimal stand-in for the browser's WebSocket, used only by this
// module's own tests.
type Listener = (event: { data?: unknown }) => void

export class FakeWebSocket {
  static OPEN = 1
  static CONNECTING = 0
  static CLOSED = 3
  static instances: FakeWebSocket[] = []

  readyState = FakeWebSocket.CONNECTING
  sent: string[] = []
  url: string
  private listeners: Record<string, Listener[]> = {}

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  addEventListener(type: string, listener: Listener): void {
    const forType = (this.listeners[type] ??= [])
    forType.push(listener)
  }

  send(data: string): void {
    this.sent.push(data)
  }

  close(): void {
    this.readyState = FakeWebSocket.CLOSED
    this.dispatch('close', {})
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN
    this.dispatch('open', {})
  }

  receive(data: unknown): void {
    this.dispatch('message', { data })
  }

  private dispatch(type: string, event: { data?: unknown }): void {
    for (const listener of this.listeners[type] ?? []) listener(event)
  }
}

export function latestSocket(): FakeWebSocket {
  const socket = FakeWebSocket.instances.at(-1)
  if (!socket) throw new Error('no FakeWebSocket was created')
  return socket
}
