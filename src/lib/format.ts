const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isUuid(value: string | undefined): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

export function personName(name: string | null | undefined) {
  const trimmed = name?.trim()
  return trimmed || 'Flatmate'
}

export function initial(name: string) {
  return Array.from(name)[0]?.toUpperCase() ?? '?'
}

export function formatWhen(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-AU', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

export function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export function listingTitle(listing: { title: string | null; address?: string | null; url: string }) {
  const title = listing.title?.trim()
  return title || listing.address?.trim() || hostname(listing.url)
}

export function featureLabel(listing: {
  bedrooms: number | null
  bathrooms: number | null
  carspaces: number | null
}) {
  const parts: string[] = []
  if (listing.bedrooms === 0) parts.push('Studio')
  else if (listing.bedrooms != null) parts.push(`${formatCount(listing.bedrooms)} bed`)
  if (listing.bathrooms != null) parts.push(`${formatCount(listing.bathrooms)} bath`)
  if (listing.carspaces != null) parts.push(`${formatCount(listing.carspaces)} car`)
  return parts.join(' · ')
}

export function formatCount(value: number) {
  return Number.isInteger(value) ? String(value) : String(value)
}

export function countLabel(photos: number, videos: number, notes: number) {
  if (photos + videos + notes === 0) return 'Nothing uploaded yet'
  const parts = [
    `${photos} ${photos === 1 ? 'photo' : 'photos'}`,
    `${videos} ${videos === 1 ? 'video' : 'videos'}`,
    `${notes} ${notes === 1 ? 'note' : 'notes'}`,
  ]
  return parts.join(' · ')
}
