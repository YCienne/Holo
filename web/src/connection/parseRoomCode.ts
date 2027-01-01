// The letters and digits the server makes codes from, which leave out ones
// that look alike: 0 and O, and 1, I and L (docs/protocol.md).
const ROOM_CODE = /^[A-HJKMNP-Z2-9]{6}$/

// Reads a code as people type it: in small letters, or split up by spaces or
// dashes. Returns null if it can't be a room code.
export function parseRoomCode(typed: string): string | null {
  const code = typed.replace(/[\s-]/g, '').toUpperCase()
  return ROOM_CODE.test(code) ? code : null
}
