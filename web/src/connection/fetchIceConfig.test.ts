import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchIceConfig, parseIceConfig } from './fetchIceConfig'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('parseIceConfig', () => {
  it('accepts a valid ice config', () => {
    const data = { iceServers: [{ urls: ['stun:a.example.com'] }] }
    expect(parseIceConfig(data)).toEqual(data)
  })

  it('accepts urls as a single string, not just an array', () => {
    const data = { iceServers: [{ urls: 'stun:a.example.com' }] }
    expect(parseIceConfig(data)).toEqual(data)
  })

  it('rejects a response with no iceServers array', () => {
    expect(parseIceConfig({ foo: 'bar' })).toBeNull()
  })

  it('rejects an ice server with a non-string url', () => {
    expect(parseIceConfig({ iceServers: [{ urls: [42] }] })).toBeNull()
  })

  it('keeps the credentials of a TURN server', () => {
    const data = {
      iceServers: [
        { urls: ['stun:a.example.com'] },
        { urls: ['turn:b.example.com'], username: 'test-user', credential: 'test-credential' },
      ],
    }
    expect(parseIceConfig(data)).toEqual(data)
  })

  it.each(['turn:b.example.com', 'turns:b.example.com'])(
    'rejects %s without complete credentials',
    (url) => {
      expect(parseIceConfig({ iceServers: [{ urls: url }] })).toBeNull()
      expect(parseIceConfig({ iceServers: [{ urls: [url], username: 'test-user' }] })).toBeNull()
      expect(
        parseIceConfig({ iceServers: [{ urls: [url], username: '', credential: '' }] }),
      ).toBeNull()
    },
  )
})

describe('fetchIceConfig', () => {
  it('returns the parsed config on a successful response', async () => {
    const data = { iceServers: [{ urls: ['stun:a.example.com'] }] }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(data) }),
    )

    expect(await fetchIceConfig()).toEqual(data)
  })

  it('falls back to a public STUN server when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))

    expect(await fetchIceConfig()).toEqual({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
  })

  it('falls back to a public STUN server when the response is not ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: () => Promise.resolve({}) }))

    expect(await fetchIceConfig()).toEqual({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
  })

  it('falls back to a public STUN server when the response shape is unexpected', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ nonsense: true }) }),
    )

    expect(await fetchIceConfig()).toEqual({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
  })
})
