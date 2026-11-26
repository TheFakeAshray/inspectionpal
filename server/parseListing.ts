export type ParsedListing = {
  title: string | null
  address: string | null
  description: string | null
  bedrooms: number | null
  bathrooms: number | null
  carspaces: number | null
  rentLabel: string | null
}

const EMPTY: ParsedListing = {
  title: null,
  address: null,
  description: null,
  bedrooms: null,
  bathrooms: null,
  carspaces: null,
  rentLabel: null,
}

export function parseListingHtml(html: string): ParsedListing {
  const parsed = { ...EMPTY }
  fillGaps(parsed, fromNextData(html))
  fillGaps(parsed, fromJsonLd(html))
  fillGaps(parsed, fromVisibleText(html))
  if (!parsed.description) {
    const meta = metaContent(html, 'og:description') ?? metaContent(html, 'description')
    if (meta && meta.length > 120 && !/^view this /i.test(meta)) parsed.description = meta
  }
  return clipListing(parsed)
}

export function clipListing(parsed: ParsedListing): ParsedListing {
  const title = clip(parsed.title, 140)
  const address = clip(parsed.address, 180)
  return {
    title: title && address && title.toLowerCase().includes(address.toLowerCase()) ? null : title,
    address,
    description: clip(cleanText(parsed.description ?? ''), 8000),
    bedrooms: count(parsed.bedrooms),
    bathrooms: count(parsed.bathrooms),
    carspaces: count(parsed.carspaces),
    rentLabel: clip(parsed.rentLabel, 40),
  }
}

export function addressFromListingUrl(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, '')
  if (host !== 'domain.com.au') return null
  const slug = url.pathname.split('/').filter(Boolean)[0] ?? ''
  const match = slug.match(/^(.*)-(nsw|vic|qld|sa|wa|tas|nt|act)-(\d{4})-\d+$/i)
  if (!match) return null
  const words = match[1].split('-').filter(Boolean).map(capitalise).join(' ')
  return `${words} ${match[2].toUpperCase()} ${match[3]}`
}

function fillGaps(target: ParsedListing, extra: Partial<ParsedListing> | null) {
  if (!extra) return
  if (!target.title && extra.title) target.title = extra.title
  if (!target.address && extra.address) target.address = extra.address
  if (!target.description && extra.description) target.description = extra.description
  if (target.bedrooms == null && extra.bedrooms != null) target.bedrooms = extra.bedrooms
  if (target.bathrooms == null && extra.bathrooms != null) target.bathrooms = extra.bathrooms
  if (target.carspaces == null && extra.carspaces != null) target.carspaces = extra.carspaces
  if (!target.rentLabel && extra.rentLabel) target.rentLabel = extra.rentLabel
}

function fromNextData(html: string): Partial<ParsedListing> | null {
  const raw = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)?.[1]
  if (!raw) return null
  try {
    const data = JSON.parse(raw) as unknown
    const props = record(record(record(record(data)?.props)?.pageProps)?.componentProps)
    if (!props) return null
    const listing = record(record(props.rootGraphQuery)?.listingByIdV2)
    if (listing) {
      const price = record(listing.priceDetails)
      return {
        title: text(listing.headline),
        address: text(record(listing.displayableAddress)?.displayAddress) ?? text(props.address),
        description: text(listing.description),
        bedrooms: number(listing.bedrooms),
        bathrooms: number(listing.bathrooms),
        carspaces: number(listing.carspaces),
        rentLabel: text(price?.displayPrice),
      }
    }
    const summary = record(props.listingSummary)
    if (summary) {
      return {
        title: text(props.headline),
        address: text(summary.address) ?? text(props.address),
        bedrooms: number(summary.beds),
        bathrooms: number(summary.baths),
        carspaces: number(summary.parking),
        rentLabel: text(summary.price),
      }
    }
    const features = record(props.generalFeatures) ?? record(record(props.listing)?.generalFeatures)
    const reaListing = record(props.listing)
    if (features || reaListing) {
      const address = record(record(reaListing?.address)?.display)
      return {
        title: text(reaListing?.title) ?? text(props.headline),
        address: text(address?.fullAddress) ?? text(reaListing?.address),
        description: text(reaListing?.description),
        bedrooms: featureCount(features, 'bedrooms') ?? number(reaListing?.bedrooms),
        bathrooms: featureCount(features, 'bathrooms') ?? number(reaListing?.bathrooms),
        carspaces: featureCount(features, 'parkingSpaces') ?? number(reaListing?.carspaces),
        rentLabel: text(record(reaListing?.price)?.display),
      }
    }
  } catch {
    return null
  }
  return null
}

function fromJsonLd(html: string): Partial<ParsedListing> | null {
  const blocks = html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)
  const found: Partial<ParsedListing> = {}
  for (const block of blocks) {
    try {
      collectJsonLd(JSON.parse(block[1]) as unknown, found)
    } catch {
      continue
    }
  }
  return found.address || found.description ? found : null
}

function collectJsonLd(value: unknown, found: Partial<ParsedListing>) {
  if (Array.isArray(value)) {
    for (const item of value) collectJsonLd(item, found)
    return
  }
  const node = record(value)
  if (!node) return
  const graph = node['@graph']
  if (Array.isArray(graph)) {
    for (const item of graph) collectJsonLd(item, found)
  }
  const type = node['@type']
  const types = Array.isArray(type) ? type.map(String) : typeof type === 'string' ? [type] : []
  if (types.includes('PostalAddress') || types.includes('Residence')) {
    found.address ??= formatAddress(node.address) ?? formatAddress(node)
  }
  if (types.includes('RealEstateListing') || types.includes('Product') || types.includes('Apartment') || types.includes('House')) {
    found.description ??= longText(node.description)
    found.title ??= text(node.name)
    found.rentLabel ??= rentFromOffer(node.offers)
    found.bedrooms ??= number(node.numberOfBedrooms) ?? number(node.numberOfRooms)
    found.bathrooms ??= number(node.numberOfBathroomsTotal)
    const address = formatAddress(node.address)
    if (address) found.address ??= address
  }
}

function fromVisibleText(html: string): Partial<ParsedListing> | null {
  const text = cleanText(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '))
  const sample = text.slice(0, 4000)
  const rent = sample.match(/\$\s?[\d,]+(?:\.\d{2})?\s*(?:per week|p\/w|weekly|\bpw\b)/i)?.[0]
  return {
    bedrooms: matchCount(sample, /(\d+(?:\.\d+)?)\s*beds?\b/i),
    bathrooms: matchCount(sample, /(\d+(?:\.\d+)?)\s*baths?\b/i),
    carspaces: matchCount(sample, /(\d+(?:\.\d+)?)\s*(?:cars?\b|car spaces?\b)/i),
    rentLabel: rent ? rent.replace(/\s+/g, ' ') : null,
  }
}

function metaContent(html: string, name: string) {
  const key = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i'),
  ]
  for (const pattern of patterns) {
    const value = pattern.exec(html)?.[1]
    if (value) return cleanText(value)
  }
  return null
}

function featureCount(features: Record<string, unknown> | null, key: string) {
  if (!features) return null
  const value = features[key]
  return number(record(value)?.value ?? value)
}

function formatAddress(value: unknown): string | null {
  if (typeof value === 'string') return cleanText(value)
  const address = record(value)
  if (!address) return null
  const street = text(address.streetAddress)
  const locality = [text(address.addressLocality), text(address.addressRegion), text(address.postalCode)]
    .filter(Boolean)
    .join(' ')
  const line = [street, locality].filter(Boolean).join(', ')
  return line || text(address.displayAddress) || text(address.name)
}

function rentFromOffer(value: unknown) {
  const offer = Array.isArray(value) ? record(value[0]) : record(value)
  if (!offer) return null
  const price = text(offer.price)
  if (!price) return null
  if (price.includes('$') || /week/i.test(price)) return price
  const currency = text(offer.priceCurrency)
  return currency === 'AUD' ? `$${price} per week` : null
}

function matchCount(text: string, pattern: RegExp) {
  return number(pattern.exec(text)?.[1])
}

function longText(value: unknown) {
  const cleaned = text(value)
  return cleaned && cleaned.length > 40 ? cleaned : null
}

function count(value: number | null) {
  if (value == null || value < 0 || value > 30) return null
  return Math.round(value * 10) / 10
}

function number(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function text(value: unknown) {
  if (typeof value !== 'string') return null
  const cleaned = cleanText(value)
  return cleaned || null
}

function clip(value: string | null, max: number) {
  if (!value) return null
  return value.length > max ? value.slice(0, max).trim() : value
}

function cleanText(value: string) {
  return decodeEntities(value)
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

function decodeEntities(value: string) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num: string) => String.fromCodePoint(Number(num)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
}

function capitalise(word: string) {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}
