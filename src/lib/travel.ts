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

export async function fetchGeocode(address: string): Promise<MapPoint> {
  const response = await fetch(`/api/geocode?q=${encodeURIComponent(address)}`)
  const body = (await response.json().catch(() => null)) as (MapPoint & { error?: string }) | null
  if (!response.ok || !body || !Number.isFinite(body.latitude)) {
    throw new Error(body?.error || "Couldn't find that address")
  }
  return { latitude: body.latitude, longitude: body.longitude }
}

export async function fetchCommute(from: MapPoint, to: MapPoint, avoid: TravelMode[] = []): Promise<CommutePlan> {
  const params = new URLSearchParams({
    fromLat: String(from.latitude),
    fromLng: String(from.longitude),
    toLat: String(to.latitude),
    toLng: String(to.longitude),
  })
  if (avoid.length > 0) params.set('avoid', avoid.join(','))
  const response = await fetch(`/api/commute?${params}`)
  const body = (await response.json().catch(() => null)) as (CommutePlan & { error?: string }) | null
  if (!response.ok || !body || !Number.isFinite(body.minutes)) {
    throw new Error(body?.error || 'Public transport lookup failed')
  }
  return body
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
