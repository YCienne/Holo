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
  })

  it('finds a room the server knows', async () => {
    const fetch = stubFetch(200)

    await expect(roomExists('K7Q29M')).resolves.toBe(true)
    expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/rooms\/K7Q29M$/))
  })

  it('reports a room the server does not know', async () => {
    stubFetch(404)

    await expect(roomExists('K7Q29M')).resolves.toBe(false)
  })

  it('throws when the server has a problem, rather than calling the code wrong', async () => {
    stubFetch(503)

    await expect(roomExists('K7Q29M')).rejects.toThrow('Could not look up the code')
  })
})
