const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export const PENDING_JOIN_KEY = 'inspectionpal.join'
export const LAST_AREA_KEY = 'inspectionpal.area'

export function makeInviteCode() {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('')
}

export function parseInvite(input: string) {
  const trimmed = input.trim()
  const fromLink = trimmed.match(/join\/([A-Za-z0-9]{6})/i)
  const raw = (fromLink?.[1] ?? trimmed).toUpperCase().replace(/[^A-Z0-9]/g, '')
  return raw.slice(0, 6)
}
