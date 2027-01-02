import { afterEach, describe, expect, it, vi } from 'vitest'
import { roomExists } from './roomExists'

function stubFetch(status: number) {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

describe('roomExists', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('finds a room the server knows', async () => {
    const fetch = stubFetch(200)

    await expect(roomExists('K7Q29M')).resolves.toBe(true)
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/\/rooms\/K7Q29M$/),
      expect.anything(),
    )
  })

  it('reports a room the server does not know', async () => {
    stubFetch(404)

    await expect(roomExists('K7Q29M')).resolves.toBe(false)
  })

  it('gives up on a server that never answers', async () => {
    const timeout = new AbortController()
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, { signal }: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              reject(new DOMException('timed out', 'TimeoutError'))
            })
          }),
      ),
    )

    const lookup = roomExists('K7Q29M')
    timeout.abort()

    await expect(lookup).rejects.toThrow('Could not reach the server')
  })

  it('asks the person to wait when the server has had too many requests', async () => {
    stubFetch(429)

    await expect(roomExists('K7Q29M')).rejects.toThrow('Too many tries')
  })

  it('throws when the server has a problem, rather than calling the code wrong', async () => {
    stubFetch(503)

    await expect(roomExists('K7Q29M')).rejects.toThrow('Could not look up the code')
  })
})
