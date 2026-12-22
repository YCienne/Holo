// A minimal stand-in for an RTCDataChannel, used only by this module's own
// tests of control-channel message handling.
type MessageListener = (event: { data: unknown }) => void

export class FakeDataChannel {
  readyState: RTCDataChannelState = 'open'
  sent: string[] = []
  private listeners: Partial<Record<string, MessageListener[]>> = {}

  addEventListener(type: string, listener: MessageListener): void {
    const forType = (this.listeners[type] ??= [])
    forType.push(listener)
  }

  removeEventListener(type: string, listener: MessageListener): void {
    this.listeners[type] = (this.listeners[type] ?? []).filter((candidate) => candidate !== listener)
  }

  send(data: string): void {
    this.sent.push(data)
  }

  dispatch(data: unknown): void {
    for (const listener of this.listeners.message ?? []) listener({ data })
  }
}
