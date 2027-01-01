import { describe, expect, it } from 'vitest'
import { parseRoomCode } from './parseRoomCode'

describe('parseRoomCode', () => {
  it.each(['K7Q29M', 'k7q29m', ' K7Q 29M ', 'k7q-29m'])('reads %j', (typed) => {
    expect(parseRoomCode(typed)).toBe('K7Q29M')
  })

  it.each(['', 'K7Q29', 'K7Q29MM', 'K7Q29!', 'K7Q290', 'K7Q29O', 'K7Q291', 'K7Q29I', 'K7Q29L'])(
    'refuses %j',
    (typed) => {
      expect(parseRoomCode(typed)).toBeNull()
    },
  )
})
