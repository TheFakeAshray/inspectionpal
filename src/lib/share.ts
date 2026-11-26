const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi
const ADDRESS_RE =
  /\b\d+[a-z]?(?:\/\d+[a-z]?)?\s+(?:[A-Za-z0-9'.,/-]+\s+){1,8}?(?:NSW|VIC|QLD|SA|WA|TAS|NT|ACT)\b(?:\s+\d{4})?/i

function urlPattern() {
  return new RegExp(URL_PATTERN.source, 'gi')
}

const PORTALS = ['realestate.com.au', 'domain.com.au', 'homely.com.au']

export function splitSharedListing(raw: string): { url: string; address: string | null } | null {
  const text = raw.replace(/\u00a0/g, ' ').trim()
  if (!text) return null
  const urls = [...text.matchAll(urlPattern())].map((match) => cleanUrl(match[0])).filter(isHttp)
  if (urls.length === 0) return null
  const url = urls.find((item) => PORTALS.some((host) => hostOf(item) === host)) ?? urls[0]
  const leftover = text.replace(urlPattern(), ' ')
  return { url, address: addressFrom(leftover) }
}

function addressFrom(text: string) {
  const match = text.match(ADDRESS_RE)
  const candidate = tidy(match?.[0] ?? '')
  if (candidate.length >= 8) return candidate
  return null
}

function tidy(value: string) {
  return value
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
    .slice(0, 180)
}

function cleanUrl(value: string) {
  return value.replace(/[),.;]+$/g, '')
}

function isHttp(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

function hostOf(value: string) {
  try {
    return new URL(value).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}
