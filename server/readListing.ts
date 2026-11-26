import { lookup } from 'node:dns/promises'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { addressFromListingUrl, clipListing, parseListingHtml, type ParsedListing } from './parseListing.ts'

export type ListingRead = ParsedListing & { warning: string | null }

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const CHROME = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
]

let chromeQueue: Promise<unknown> = Promise.resolve()

export async function readListing(rawUrl: string): Promise<ListingRead> {
  const url = await publicListingUrl(rawUrl)
  const fetched = await fetchHtml(url)
  let parsed = fetched && !pageBlocked(fetched.html) ? parseListingHtml(fetched.html) : emptyListing()
  if (!hasDetails(parsed)) {
    const rendered = await renderWithChrome(url.toString()).catch(() => null)
    if (rendered && !pageBlocked(rendered)) parsed = parseListingHtml(rendered)
  }
  if (!parsed.address) parsed = { ...parsed, address: addressFromListingUrl(url) }
  parsed = clipListing(parsed)
  return { ...parsed, warning: hasDetails(parsed) ? null : warningFor(url, Boolean(parsed.address)) }
}

async function publicListingUrl(rawUrl: string) {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error('That link does not look valid')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Use an http or https link')
  url.username = ''
  url.password = ''
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (!host.includes('.') || host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost')) {
    throw new Error('That link does not look like a public listing')
  }
  if (isPrivateIp(host)) throw new Error('That link does not look like a public listing')
  const resolved = await lookup(host, { all: true }).catch(() => [])
  if (resolved.length === 0 || resolved.some((entry) => isPrivateIp(entry.address))) {
    throw new Error('That link does not look like a public listing')
  }
  return url
}

async function fetchHtml(url: URL) {
  let current = url
  for (let hop = 0; hop < 4; hop += 1) {
    const response = await fetch(current, {
      redirect: 'manual',
      headers: { 'user-agent': USER_AGENT, accept: 'text/html', 'accept-language': 'en-AU,en;q=0.9' },
      signal: AbortSignal.timeout(8000),
    }).catch(() => null)
    if (!response) return null
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) return null
      current = await publicListingUrl(new URL(location, current).toString())
      continue
    }
    if (response.status === 403 || response.status === 429) return null
    const html = await readBody(response, 1_500_000)
    return { html, status: response.status }
  }
  return null
}

async function readBody(response: Response, max: number) {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const chunks: Uint8Array[] = []
  let total = 0
  while (total < max) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    chunks.push(value)
    total += value.length
  }
  await reader.cancel().catch(() => undefined)
  const bytes = new Uint8Array(Math.min(total, max))
  let offset = 0
  for (const chunk of chunks) {
    const slice = chunk.subarray(0, bytes.length - offset)
    bytes.set(slice, offset)
    offset += slice.length
    if (offset >= bytes.length) break
  }
  return new TextDecoder().decode(bytes)
}

function renderWithChrome(url: string) {
  const run = chromeQueue.then(() => dumpDom(url))
  chromeQueue = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

function dumpDom(url: string) {
  const bin = CHROME.find((path) => existsSync(path))
  if (!bin) return Promise.resolve(null)
  return new Promise<string | null>((resolve) => {
    const child = spawn(
      bin,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-first-run',
        '--disable-extensions',
        '--timeout=20000',
        '--virtual-time-budget=8000',
        '--dump-dom',
        url,
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    )
    const timer = setTimeout(() => child.kill(), 22000)
    let out = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      if (out.length < 2_000_000) out += chunk
      else child.kill()
    })
    child.on('error', () => {
      clearTimeout(timer)
      resolve(null)
    })
    child.on('close', () => {
      clearTimeout(timer)
      resolve(out.length > 1000 ? out : null)
    })
  })
}

function pageBlocked(html: string) {
  return html.length < 2000 || html.includes('KPSDK') || html.includes('Access Denied') || /captcha/i.test(html.slice(0, 4000))
}

function hasDetails(parsed: ParsedListing) {
  return parsed.bedrooms != null || parsed.bathrooms != null || parsed.carspaces != null || Boolean(parsed.description)
}

function warningFor(url: URL, hasAddress: boolean) {
  const host = url.hostname.replace(/^www\./, '')
  if (host === 'realestate.com.au') {
    return 'realestate.com.au blocks automatic reading. Type the beds, baths, car spaces, address, and description yourself.'
  }
  if (hasAddress) {
    return 'The address was taken from the link. Beds, baths, car spaces, and the description still need to be typed in.'
  }
  return "That page didn't include the listing details. You can type them in."
}

function emptyListing(): ParsedListing {
  return {
    title: null,
    address: null,
    description: null,
    bedrooms: null,
    bathrooms: null,
    carspaces: null,
    rentLabel: null,
  }
}

function isPrivateIp(value: string) {
  const ip = value.toLowerCase()
  if (ip === '::1' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) return true
  const parts = ip.split('.').map((part) => Number(part))
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false
  const [a, b] = parts
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  )
}
