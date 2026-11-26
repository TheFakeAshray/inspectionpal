export type MapPoint = {
  latitude: number
  longitude: number
}

export type CommutePlan = {
  minutes: number
  transfers: number
  distanceMeters: number
  summary: string
  walkMinutes: number
}

export const TRAVEL_MODES = [
  { id: 'bus', label: 'Bus' },
  { id: 'train', label: 'Train' },
  { id: 'metro', label: 'Metro' },
  { id: 'light_rail', label: 'Light rail' },
  { id: 'ferry', label: 'Ferry' },
] as const

export type TravelMode = (typeof TRAVEL_MODES)[number]['id']

export function avoidSummary(modes: TravelMode[]) {
  const labels = TRAVEL_MODES.filter((mode) => modes.includes(mode.id)).map((mode) => mode.label.toLowerCase())
  if (labels.length === 0) return ''
  if (labels.length === 1) return `Avoids ${labels[0]}`
  if (labels.length === 2) return `Avoids ${labels[0]} and ${labels[1]}`
  return `Avoids ${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`
}

const geocodeCache = new Map<string, MapPoint>()

export async function fetchGeocode(address: string): Promise<MapPoint> {
  const query = address.replace(/\s+/g, ' ').trim()
  if (query.length < 3 || query.length > 180) throw new Error('Enter a street address')
  const key = query.toLowerCase()
  const cached = geocodeCache.get(key)
  if (cached) return cached
  const url = new URL('https://photon.komoot.io/api/')
  url.searchParams.set('q', query)
  url.searchParams.set('limit', '1')
  url.searchParams.set('bbox', '110,-45,160,-8')
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error("Couldn't find that address")
  const body = (await response.json().catch(() => null)) as {
    features?: { geometry?: { coordinates?: number[] } }[]
  } | null
  const [longitude, latitude] = body?.features?.[0]?.geometry?.coordinates ?? []
  const point = { latitude: Number(latitude), longitude: Number(longitude) }
  if (!inAustralia(point)) throw new Error("Couldn't find that address in Australia")
  geocodeCache.set(key, point)
  return point
}

export async function fetchCommute(from: MapPoint, to: MapPoint, avoid: TravelMode[] = []): Promise<CommutePlan> {
  const { planCommute } = await import('../../server/travel.ts')
  return planCommute(from, to, avoid)
}

function inAustralia(point: MapPoint) {
  return (
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= -45 &&
    point.latitude <= -8 &&
    point.longitude >= 110 &&
    point.longitude <= 160
  )
}

export function directionsUrl(from: MapPoint, to: MapPoint) {
  const params = new URLSearchParams({
    api: '1',
    origin: `${from.latitude},${from.longitude}`,
    destination: `${to.latitude},${to.longitude}`,
    travelmode: 'transit',
  })
  return `https://www.google.com/maps/dir/?${params}`
}

export function formatDistance(meters: number) {
  if (!Number.isFinite(meters) || meters <= 0) return ''
  if (meters < 950) return `${Math.max(1, Math.round(meters / 10) * 10)} m`
  const km = meters / 1000
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`
}

export function formatTransfers(transfers: number) {
  if (transfers <= 0) return 'direct'
  return transfers === 1 ? '1 change' : `${transfers} changes`
}
