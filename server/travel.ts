const USER_AGENT = 'InspectionPal/0.1 (personal rental inspection app)'
const GEOCODE_URL = 'https://nominatim.openstreetmap.org/search'

export type MapPoint = { latitude: number; longitude: number }

export type CommutePlan = {
  minutes: number
  transfers: number
  distanceMeters: number
  summary: string
  walkMinutes: number
}

const cache = new Map<string, MapPoint>()
let geocodeQueue: Promise<unknown> = Promise.resolve()
let lastGeocode = 0

export async function geocodeAddress(query: string): Promise<MapPoint> {
  const address = query.replace(/\s+/g, ' ').trim()
  if (address.length < 3 || address.length > 180) throw new Error('Enter a street address')
  const key = address.toLowerCase()
  const cached = cache.get(key)
  if (cached) return cached
  const point = await enqueueGeocode(address)
  cache.set(key, point)
  return point
}

const TRAVEL_MODES = ['bus', 'train', 'metro', 'light_rail', 'ferry'] as const
type TravelMode = (typeof TRAVEL_MODES)[number]

const REQUESTED_MODES: Record<TravelMode, string[]> = {
  bus: ['BUS', 'COACH'],
  train: ['RAIL'],
  metro: ['SUBWAY'],
  light_rail: ['TRAM'],
  ferry: ['FERRY'],
}

export async function planCommute(from: MapPoint, to: MapPoint, avoid: string[] = []): Promise<CommutePlan> {
  assertPoint(from)
  assertPoint(to)
  const skipped = travelModes(avoid)
  if (skipped.length === TRAVEL_MODES.length) throw new Error('Leave one way to travel so a trip can still be planned.')
  const url = new URL('https://api.transitous.org/api/v1/plan')
  url.searchParams.set('fromPlace', `${from.latitude},${from.longitude}`)
  url.searchParams.set('toPlace', `${to.latitude},${to.longitude}`)
  url.searchParams.set('time', morningCommuteTime())
  url.searchParams.set('numItineraries', '4')
  if (skipped.length > 0) {
    const allowed = TRAVEL_MODES.filter((mode) => !skipped.includes(mode)).flatMap((mode) => REQUESTED_MODES[mode])
    url.searchParams.set('transitModes', allowed.join(','))
  }
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw new Error('Public transport lookup failed')
  const body = (await response.json()) as { itineraries?: Itinerary[] }
  const itineraries = (body.itineraries ?? []).filter((item) => Array.isArray(item.legs) && item.legs.length > 0)
  const usable = itineraries.filter((item) => !usesAvoidedMode(item, skipped))
  const transit = usable.filter((item) => item.legs.some((leg) => leg.mode !== 'WALK'))
  const best = shortest(skipped.length > 0 ? transit : transit.length > 0 ? transit : usable)
  if (!best) {
    throw new Error(skipped.length > 0 ? `No morning trip ${avoidPhrase(skipped)}.` : 'No public transport trip was found')
  }
  const firstWalk = best.legs[0]?.mode === 'WALK' ? Math.round((best.legs[0].duration ?? 0) / 60) : 0
  return {
    minutes: Math.max(1, Math.round(best.duration / 60)),
    transfers: Math.max(0, best.transfers ?? transitRides(best) - 1),
    distanceMeters: Math.round(tripDistance(best)),
    summary: rideSummary(best),
    walkMinutes: firstWalk,
  }
}

async function enqueueGeocode(address: string) {
  const run = geocodeQueue.then(async () => {
    const wait = Math.max(0, 1100 - (Date.now() - lastGeocode))
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
    lastGeocode = Date.now()
    return requestGeocode(address)
  })
  geocodeQueue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

async function requestGeocode(address: string): Promise<MapPoint> {
  const url = new URL(GEOCODE_URL)
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('limit', '1')
  url.searchParams.set('countrycodes', 'au')
  url.searchParams.set('q', address)
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error("Couldn't find that address")
  const rows = (await response.json()) as { lat?: string; lon?: string }[]
  const row = rows[0]
  const point = {
    latitude: Number(row?.lat),
    longitude: Number(row?.lon),
  }
  assertPoint(point)
  return point
}

function morningCommuteTime() {
  const timeZone = 'Australia/Sydney'
  const now = new Date()
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(now)
  const date = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const extra = weekday === 'Sat' ? 2 : weekday === 'Sun' ? 1 : 0
  const [year, month, day] = date.split('-').map(Number)
  const morning = new Date(Date.UTC(year, month - 1, day + extra))
  return `${morning.toISOString().slice(0, 10)}T08:30:00${sydneyOffset(now)}`
}

function sydneyOffset(date: Date) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'Australia/Sydney', timeZoneName: 'shortOffset' })
    .formatToParts(date)
    .find((part) => part.type === 'timeZoneName')?.value
  const match = name?.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/)
  if (!match) return '+10:00'
  return `${match[1]}${match[2].padStart(2, '0')}:${match[3] ?? '00'}`
}

function travelModes(values: string[]): TravelMode[] {
  const wanted = new Set(values)
  return TRAVEL_MODES.filter((mode) => wanted.has(mode))
}

function usesAvoidedMode(itinerary: Itinerary, skipped: TravelMode[]) {
  return itinerary.legs.some((leg) => {
    const family = legFamily(leg.mode)
    return family != null && skipped.includes(family)
  })
}

function legFamily(mode: string): TravelMode | null {
  const name = mode.toUpperCase()
  if (name === 'BUS' || name === 'COACH') return 'bus'
  if (name.includes('RAIL')) return 'train'
  if (name === 'SUBWAY' || name === 'METRO') return 'metro'
  if (name === 'TRAM') return 'light_rail'
  if (name === 'FERRY') return 'ferry'
  return null
}

function avoidPhrase(modes: TravelMode[]) {
  const labels = modes.map((mode) => (mode === 'light_rail' ? 'light rail' : mode))
  if (labels.length === 1) return `avoids ${labels[0]}`
  if (labels.length === 2) return `avoids ${labels[0]} and ${labels[1]}`
  return `avoids ${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`
}

function shortest(itineraries: Itinerary[]) {
  return itineraries.reduce<Itinerary | null>((best, item) => {
    if (!Number.isFinite(item.duration)) return best
    if (!best || item.duration < best.duration) return item
    return best
  }, null)
}

function transitRides(itinerary: Itinerary) {
  return itinerary.legs.filter((leg) => leg.mode !== 'WALK').length
}

function rideSummary(itinerary: Itinerary) {
  const rides = itinerary.legs.filter((leg) => leg.mode !== 'WALK').map(rideName).filter((name) => name.length > 0)
  return rides.join(', then ')
}

function rideName(leg: Leg) {
  const short = leg.routeShortName?.trim()
  if (short && /rail|subway|metro|tram/i.test(leg.mode)) return short
  if (short) return `${short} ${modeWord(leg.mode)}`
  return modeWord(leg.mode)
}

function modeWord(mode: string) {
  if (mode === 'BUS' || mode === 'COACH') return 'bus'
  if (mode === 'TRAM') return 'light rail'
  if (mode === 'FERRY') return 'ferry'
  if (mode === 'SUBWAY') return 'metro'
  return 'train'
}

function tripDistance(itinerary: Itinerary) {
  return itinerary.legs.reduce((total, leg) => {
    if (typeof leg.distance === 'number' && leg.distance > 0) return total + leg.distance
    const from = leg.from
    const to = leg.to
    if (!from || !to) return total
    return total + haversine(from.lat, from.lon, to.lat, to.lon)
  }, 0)
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number) {
  const radius = 6371000
  const toRad = (value: number) => (value * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(a)))
}

function assertPoint(point: MapPoint) {
  if (
    !Number.isFinite(point.latitude) ||
    !Number.isFinite(point.longitude) ||
    point.latitude < -45 ||
    point.latitude > -8 ||
    point.longitude < 110 ||
    point.longitude > 160
  ) {
    throw new Error("Couldn't find that address in Australia")
  }
}

type Leg = {
  mode: string
  duration?: number
  distance?: number
  routeShortName?: string
  from?: { lat: number; lon: number }
  to?: { lat: number; lon: number }
}

type Itinerary = {
  duration: number
  transfers?: number
  legs: Leg[]
}
