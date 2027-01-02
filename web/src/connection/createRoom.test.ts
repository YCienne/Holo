import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRoom } from './createRoom'

function stubFetch(response: { ok: boolean; status?: number; json: () => Promise<unknown> }) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
}

describe('createRoom', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns the created room code', async () => {
    stubFetch({ ok: true, json: () => Promise.resolve({ code: 'ABC123' }) })

    await expect(createRoom()).resolves.toEqual({ code: 'ABC123' })
  })

  it('throws when the server responds with an error status', async () => {
    stubFetch({ ok: false, json: () => Promise.resolve({}) })

    await expect(createRoom()).rejects.toThrow('Could not create a room')
  })

  it('asks the person to wait when the server has had too many requests', async () => {
    stubFetch({ ok: false, status: 429, json: () => Promise.resolve({}) })

    await expect(createRoom()).rejects.toThrow('Too many tries')
  })

  it('throws when the response shape is unexpected', async () => {
    stubFetch({ ok: true, json: () => Promise.resolve({ nope: true }) })

    await expect(createRoom()).rejects.toThrow('Unexpected response creating a room')
  })
})
