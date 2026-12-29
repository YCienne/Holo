import { describe, expect, it } from 'vitest'
import { parseServerMessage } from './parseServerMessage'

describe('parseServerMessage', () => {
  it.each(['peer-joined', 'peer-left', 'room-full'])('parses a bare %s message', (type) => {
    expect(parseServerMessage(JSON.stringify({ type }))).toEqual({ type })
  })

  it('parses an error message', () => {
    const raw = JSON.stringify({ type: 'error', code: 'room-not-found', message: 'No such room' })
    expect(parseServerMessage(raw)).toEqual({
      type: 'error',
      code: 'room-not-found',
      message: 'No such room',
    })
  })

  it('parses an offer message', () => {
    const raw = JSON.stringify({ type: 'offer', sdp: 'v=0...' })
    expect(parseServerMessage(raw)).toEqual({ type: 'offer', sdp: 'v=0...' })
  })

  it('parses an answer message', () => {
    const raw = JSON.stringify({ type: 'answer', sdp: 'v=0...' })
    expect(parseServerMessage(raw)).toEqual({ type: 'answer', sdp: 'v=0...' })
  })

  it('parses an ice-candidate message', () => {
    const candidate = { candidate: 'candidate:1 1 udp...', sdpMid: '0', sdpMLineIndex: 0 }
    const raw = JSON.stringify({ type: 'ice-candidate', candidate })
    expect(parseServerMessage(raw)).toEqual({ type: 'ice-candidate', candidate })
  })

  it('drops non-JSON input', () => {
    expect(parseServerMessage('not json')).toBeNull()
  })

  it('drops input with no type field', () => {
    expect(parseServerMessage(JSON.stringify({ foo: 'bar' }))).toBeNull()
  })

  it('drops an unknown message type', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'not-a-real-type' }))).toBeNull()
  })

  it('drops an error message missing its code', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'error', message: 'oops' }))).toBeNull()
  })

  it('drops an offer message missing its sdp', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'offer' }))).toBeNull()
  })

  it('drops an ice-candidate message whose candidate is not an object', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'ice-candidate', candidate: 'nope' }))).toBeNull()
  })
})
