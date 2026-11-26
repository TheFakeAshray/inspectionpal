import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { readListing } from './readListing.ts'
import { geocodeAddress, planCommute } from './travel.ts'

export function listingPlugin(): Plugin {
  return {
    name: 'listing-preview',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void handle(req, res, next)
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void handle(req, res, next)
      })
    },
  }
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  next: (error?: unknown) => void,
) {
  const requestUrl = new URL(req.url ?? '/', 'http://localhost')
  if (requestUrl.pathname === '/api/geocode') {
    await geocode(requestUrl, res)
    return
  }
  if (requestUrl.pathname === '/api/commute') {
    await commute(requestUrl, res)
    return
  }
  if (requestUrl.pathname !== '/api/listing') {
    next()
    return
  }
  if (req.method !== 'GET') {
    send(res, 405, { error: 'Use a GET request' })
    return
  }
  const target = requestUrl.searchParams.get('url')?.trim()
  if (!target) {
    send(res, 400, { error: 'Add a listing link' })
    return
  }
  try {
    send(res, 200, await readListing(target))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not read that listing'
    send(res, 400, { error: message })
  }
}

async function geocode(requestUrl: URL, res: ServerResponse) {
  const query = requestUrl.searchParams.get('q')?.trim() ?? ''
  try {
    send(res, 200, await geocodeAddress(query))
  } catch (error) {
    send(res, 400, { error: error instanceof Error ? error.message : "Couldn't find that address" })
  }
}

async function commute(requestUrl: URL, res: ServerResponse) {
  const from = point(requestUrl, 'fromLat', 'fromLng')
  const to = point(requestUrl, 'toLat', 'toLng')
  if (!from || !to) {
    send(res, 400, { error: 'That trip is missing a location' })
    return
  }
  try {
    send(res, 200, await planCommute(from, to, avoidModes(requestUrl)))
  } catch (error) {
    send(res, 400, { error: error instanceof Error ? error.message : 'Public transport lookup failed' })
  }
}

function avoidModes(requestUrl: URL) {
  const allowed = new Set(['bus', 'train', 'metro', 'light_rail', 'ferry'])
  return (requestUrl.searchParams.get('avoid') ?? '')
    .split(',')
    .map((mode) => mode.trim())
    .filter((mode) => allowed.has(mode))
    .slice(0, 5)
}

function point(requestUrl: URL, latKey: string, lngKey: string) {
  const latitude = Number(requestUrl.searchParams.get(latKey))
  const longitude = Number(requestUrl.searchParams.get(lngKey))
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  return { latitude, longitude }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}
