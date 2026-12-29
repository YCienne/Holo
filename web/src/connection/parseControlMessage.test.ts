import { describe, expect, it } from 'vitest'
import { parseControlMessage } from './parseControlMessage'

describe('parseControlMessage', () => {
  it('parses a valid hologram message', () => {
    expect(parseControlMessage(JSON.stringify({ type: 'hologram', state: 'off' }))).toEqual({
      type: 'hologram',
      state: 'off',
    })
  })

  it('parses a valid quality message', () => {
    expect(parseControlMessage(JSON.stringify({ type: 'quality', level: 'reduced' }))).toEqual({
      type: 'quality',
      level: 'reduced',
    })
  })

  it('parses a valid bye message', () => {
    expect(parseControlMessage(JSON.stringify({ type: 'bye' }))).toEqual({ type: 'bye' })
  })

  it('drops non-JSON input', () => {
    expect(parseControlMessage('not json')).toBeNull()
  })

  it('drops an unknown message type', () => {
    expect(parseControlMessage(JSON.stringify({ type: 'nonsense' }))).toBeNull()
  })

  it('drops a hologram message with an invalid state', () => {
    expect(parseControlMessage(JSON.stringify({ type: 'hologram', state: 'sideways' }))).toBeNull()
  })

  it('drops a quality message with an invalid level', () => {
    expect(parseControlMessage(JSON.stringify({ type: 'quality', level: 'blazing' }))).toBeNull()
  })
})
