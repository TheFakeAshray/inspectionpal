export function normalizeUrl(input: string) {
  const trimmed = input.trim()
  if (!trimmed) throw new Error('Enter a listing link')
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  let url: URL
  try {
    url = new URL(withProtocol)
  } catch {
    throw new Error('That link does not look valid')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Use an http or https link')
  }
  if (!url.hostname.includes('.')) throw new Error('That link does not look valid')
  if (url.toString().length > 2000) throw new Error('That link is too long')
  return url.toString()
}

export function safeHttpUrl(input: string | null | undefined) {
  if (!input) return null
  try {
    const url = new URL(input)
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString()
  } catch {
    return null
  }
  return null
}
