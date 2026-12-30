import { createSocket } from 'node:dgram'
import type { Socket } from 'node:dgram'
import { once } from 'node:events'
import type { Page } from '@playwright/test'

export type Side = 'a' | 'b'

interface Endpoint {
  // Stands in for this side: the other side sends here, and it is passed on.
  socket: Socket
  // Identifies which of this side's peer connections the address belongs to.
  ufrag: string | null
  address: string
  port: number | null
}

// The network between the two browsers, so that a test can cut it. Chrome's
// own network settings can't: they don't apply to WebRTC.
//
// Each side is told that the other lives at one of our sockets, by rewriting
// its ICE candidates, and every packet is passed on from there. While the
// network is cut, packets just vanish, as they do for a phone losing signal:
// nobody is told that a connection has closed.
export class TestNetwork {
  private readonly endpoints: Record<Side, Endpoint>
  private isCut = false

  private constructor(a: Socket, b: Socket) {
    this.endpoints = {
      a: { socket: a, ufrag: null, address: '', port: null },
      b: { socket: b, ufrag: null, address: '', port: null },
    }
    this.passOn('a', 'b')
    this.passOn('b', 'a')
  }

  static async start(): Promise<TestNetwork> {
    const sockets = [createSocket('udp4'), createSocket('udp4')] as const
    await Promise.all(
      sockets.map((socket) => {
        socket.on('error', () => undefined) // a browser that has gone away
        socket.bind(0)
        return once(socket, 'listening')
      }),
    )
    return new TestNetwork(...sockets)
  }

  stop(): void {
    this.endpoints.a.socket.close()
    this.endpoints.b.socket.close()
  }

  // Call before the page loads.
  async connect(page: Page, side: Side): Promise<void> {
    const other = side === 'a' ? 'b' : 'a'
    await page.exposeFunction('routeCandidate', (line: string) => this.routeCandidate(line, other))
    await page.routeWebSocket(/\/ws\//, (browserSide) => {
      if (this.isCut) return // looks like it is still connecting, for ever
      const serverSide = browserSide.connectToServer()
      browserSide.onMessage((message) => {
        if (!this.isCut) serverSide.send(message)
      })
      serverSide.onMessage((message) => {
        if (!this.isCut) browserSide.send(message)
      })
      browserSide.onClose(() => {
        if (!this.isCut) void serverSide.close()
      })
    })
  }

  // Cuts the network for good: once restored, both sides can only reach each
  // other over new connections, like a phone that moved from Wi-Fi to mobile
  // data.
  cut(): void {
    this.isCut = true
    this.endpoints.a.port = null
    this.endpoints.b.port = null
  }

  restore(): void {
    this.isCut = false
  }

  private passOn(receiver: Side, sender: Side): void {
    this.endpoints[receiver].socket.on('message', (packet, source) => {
      const { address, port } = this.endpoints[receiver]
      if (this.isCut || port === null || source.port !== this.endpoints[sender].port) return
      // Sent from the sender's stand-in, so the receiver sees the address it
      // was told about.
      this.endpoints[sender].socket.send(packet, port, address)
    })
  }

  // Returns the candidate with our address in it, or null to leave it out.
  // One address per connection is enough, so any others are left out.
  private routeCandidate(line: string, owner: Side): string | null {
    const fields = line.split(' ')
    const [, , protocol, , address, port, , type] = fields
    const ufrag = fields[fields.indexOf('ufrag') + 1]
    const endpoint = this.endpoints[owner]
    const isUsable = protocol.toLowerCase() === 'udp' && type === 'host' && /^[\d.]+$/.test(address)
    if (!isUsable || ufrag === endpoint.ufrag) return null

    endpoint.ufrag = ufrag
    endpoint.address = address
    endpoint.port = Number(port)
    fields[5] = String(endpoint.socket.address().port)
    return fields.join(' ')
  }
}
