import type { User } from '@supabase/supabase-js'
import { isAreaId, type AreaId } from './areas'
import { compressImage } from './compressImage'
import { makeInviteCode, parseInvite } from './invite'
import { client } from './supabase'
import type { CommutePlace, Group, GroupSummary, Listing, MediaItem, Member, Note, Profile } from './types'
import { fetchGeocode, TRAVEL_MODES, type TravelMode } from './travel'

type Raw = Record<string, unknown>

const PROFILE_COLUMNS = 'id, display_name, avatar_url, created_at'
const SIGNED_URL_SECONDS = 60 * 60
const VIDEO_LIMIT = 100 * 1024 * 1024

function asRow(value: unknown): Raw | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Raw
}

function asRows(value: unknown): Raw[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const row = asRow(item)
    return row ? [row] : []
  })
}

function text(value: unknown) {
  return typeof value === 'string' ? value : null
}

function integer(value: unknown) {
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : 0
  return Number.isFinite(number) ? number : 0
}

function optionalNumber(value: unknown) {
  if (value == null || value === '') return null
  const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isFinite(number) ? number : null
}

function clip(value: string, max: number) {
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : null
}

function countOrNull(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return null
  const number = Number(trimmed)
  if (!Number.isFinite(number) || number < 0 || number > 30) {
    throw new Error('Beds, baths, and car spaces need to be numbers from 0 to 30.')
  }
  return Math.round(number * 10) / 10
}

function listingFields(input: {
  url: string
  title: string
  address: string
  rentLabel: string
  bedrooms: string
  bathrooms: string
  carspaces: string
  description: string
}) {
  return {
    url: input.url,
    title: clip(input.title, 140),
    address: clip(input.address, 180),
    rent_label: clip(input.rentLabel, 40),
    bedrooms: countOrNull(input.bedrooms),
    bathrooms: countOrNull(input.bathrooms),
    carspaces: countOrNull(input.carspaces),
    description: clip(input.description, 8000),
  }
}

async function locatedListing(input: {
  url: string
  title: string
  address: string
  rentLabel: string
  bedrooms: string
  bathrooms: string
  carspaces: string
  description: string
}) {
  const fields = listingFields(input)
  if (!fields.address) return { ...fields, latitude: null, longitude: null }
  const point = await fetchGeocode(fields.address).catch(() => null)
  return {
    ...fields,
    latitude: point?.latitude ?? null,
    longitude: point?.longitude ?? null,
  }
}

function nested(value: unknown) {
  if (Array.isArray(value)) return asRow(value[0])
  return asRow(value)
}

function authorFrom(value: unknown) {
  const row = nested(value)
  if (!row) return null
  return {
    display_name: text(row.display_name),
    avatar_url: text(row.avatar_url),
  }
}

function normalizeProfile(value: unknown): Profile {
  const row = asRow(value)
  if (!row || typeof row.id !== 'string') throw new Error('Could not read that profile')
  return {
    id: row.id,
    display_name: text(row.display_name),
    avatar_url: text(row.avatar_url),
    created_at: text(row.created_at) ?? new Date().toISOString(),
  }
}

function normalizeGroup(value: unknown): Group {
  const row = asRow(value)
  if (!row || typeof row.id !== 'string' || typeof row.name !== 'string' || typeof row.invite_code !== 'string') {
    throw new Error('Could not read that group')
  }
  return {
    id: row.id,
    name: row.name,
    invite_code: row.invite_code,
    created_by: text(row.created_by),
    created_at: text(row.created_at) ?? new Date().toISOString(),
  }
}

function normalizeListing(value: unknown, coverUrl: string | null = null): Listing {
  const row = asRow(value)
  if (!row || typeof row.id !== 'string' || typeof row.group_id !== 'string' || typeof row.url !== 'string') {
    throw new Error('Could not read that listing')
  }
  return {
    id: row.id,
    group_id: row.group_id,
    url: row.url,
    title: text(row.title),
    address: text(row.address),
    rent_label: text(row.rent_label),
    bedrooms: optionalNumber(row.bedrooms),
    bathrooms: optionalNumber(row.bathrooms),
    carspaces: optionalNumber(row.carspaces),
    description: text(row.description),
    latitude: optionalNumber(row.latitude),
    longitude: optionalNumber(row.longitude),
    created_by: text(row.created_by),
    created_at: text(row.created_at) ?? new Date().toISOString(),
    photo_count: integer(row.photo_count),
    video_count: integer(row.video_count),
    note_count: integer(row.note_count),
    cover_path: text(row.cover_path),
    cover_url: coverUrl,
    author: authorFrom(row.author),
  }
}

function normalizeMedia(value: unknown, url: string | null): MediaItem {
  const row = asRow(value)
  if (!row || typeof row.id !== 'string' || typeof row.storage_path !== 'string') {
    throw new Error('Could not read that file')
  }
  return {
    id: row.id,
    listing_id: text(row.listing_id) ?? '',
    group_id: text(row.group_id) ?? '',
    storage_path: row.storage_path,
    kind: row.kind === 'video' ? 'video' : 'photo',
    area: isAreaId(row.area) ? row.area : 'other',
    caption: text(row.caption),
    created_by: text(row.created_by),
    created_at: text(row.created_at) ?? new Date().toISOString(),
    author: authorFrom(row.author),
    url,
  }
}

function normalizeNote(value: unknown): Note {
  const row = asRow(value)
  if (!row || typeof row.id !== 'string' || typeof row.body !== 'string') {
    throw new Error('Could not read that note')
  }
  return {
    id: row.id,
    listing_id: text(row.listing_id) ?? '',
    author_id: text(row.author_id),
    body: row.body,
    created_at: text(row.created_at) ?? new Date().toISOString(),
    author: authorFrom(row.author),
  }
}

async function signedUrlMap(paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))]
  const map = new Map<string, string>()
  for (let index = 0; index < unique.length; index += 50) {
    const slice = unique.slice(index, index + 50)
    const { data, error } = await client().storage.from('media').createSignedUrls(slice, SIGNED_URL_SECONDS)
    if (error) throw error
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) map.set(item.path, item.signedUrl)
    }
  }
  return map
}

async function currentUser(): Promise<User> {
  const { data, error } = await client().auth.getUser()
  if (error) throw error
  if (!data.user) throw new Error('Not signed in')
  return data.user
}

export async function ensureProfile(user: User): Promise<Profile> {
  const existing = await client().from('profiles').select(PROFILE_COLUMNS).eq('id', user.id).maybeSingle()
  if (existing.error) throw existing.error
  if (existing.data) return normalizeProfile(existing.data)

  const metadata = user.user_metadata ?? {}
  const displayName =
    text(metadata.full_name) ?? text(metadata.name) ?? user.email?.split('@')[0] ?? 'Flatmate'
  const avatar = text(metadata.avatar_url) ?? text(metadata.picture)
  const inserted = await client()
    .from('profiles')
    .insert({ id: user.id, display_name: displayName, avatar_url: avatar })
    .select(PROFILE_COLUMNS)
    .single()

  if (inserted.error && inserted.error.code !== '23505') throw inserted.error
  if (inserted.data) return normalizeProfile(inserted.data)

  const again = await client().from('profiles').select(PROFILE_COLUMNS).eq('id', user.id).single()
  if (again.error) throw again.error
  return normalizeProfile(again.data)
}

async function requireUser() {
  const user = await currentUser()
  await ensureProfile(user)
  return user.id
}

export async function createGroup(name: string) {
  await requireUser()
  const trimmed = name.trim()
  let lastError: unknown = new Error('Could not create the group')
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const invite = makeInviteCode()
    const { data, error } = await client().rpc('create_group', { group_name: trimmed, invite })
    if (!error && typeof data === 'string') return data
    lastError = error ?? lastError
    if (!error || error.code !== '23505') break
  }
  throw lastError
}

export async function joinGroup(invite: string) {
  await requireUser()
  const code = parseInvite(invite)
  if (code.length !== 6) throw new Error('Enter the 6 character invite code')
  const { data, error } = await client().rpc('join_group', { invite: code })
  if (error) throw error
  if (typeof data !== 'string') throw new Error('Could not join that group')
  return data
}

export async function listMyGroups(): Promise<GroupSummary[]> {
  const user = await currentUser()
  const { data, error } = await client()
    .from('group_members')
    .select('role, group:groups!group_id(id, name, invite_code, created_by, created_at)')
    .eq('user_id', user.id)
  if (error) throw error
  return asRows(data)
    .map((row) => {
      const group = normalizeGroup(Array.isArray(row.group) ? row.group[0] : row.group)
      const role: GroupSummary['role'] = row.role === 'owner' ? 'owner' : 'member'
      return { ...group, role }
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export async function getGroup(id: string) {
  const { data, error } = await client()
    .from('groups')
    .select('id, name, invite_code, created_by, created_at')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('That group is not available. Ask for a new invite.')
  return normalizeGroup(data)
}

export async function listMembers(groupId: string): Promise<Member[]> {
  const { data, error } = await client()
    .from('group_members')
    .select('role, profile:profiles!user_id(id, display_name, avatar_url)')
    .eq('group_id', groupId)
  if (error) throw error
  return asRows(data).flatMap((row) => {
    const profile = nested(row.profile)
    if (!profile || typeof profile.id !== 'string') return []
    const role = row.role === 'owner' ? 'owner' : 'member'
    return [
      {
        role,
        profile: {
          id: profile.id,
          display_name: text(profile.display_name),
          avatar_url: text(profile.avatar_url),
        },
      } satisfies Member,
    ]
  })
}

export async function listListings(groupId: string) {
  const { data, error } = await client()
    .from('listing_cards')
    .select('*')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false })
  if (error) throw error
  const listings = asRows(data).map((row) => normalizeListing(row))
  const urls = await signedUrlMap(listings.flatMap((listing) => (listing.cover_path ? [listing.cover_path] : [])))
  return listings.map((listing) => ({
    ...listing,
    cover_url: listing.cover_path ? (urls.get(listing.cover_path) ?? null) : null,
  }))
}

export async function getListing(id: string) {
  const { data, error } = await client()
    .from('listings')
    .select(
      '*, author:profiles!created_by(display_name, avatar_url)',
    )
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('That listing is not in your group.')
  return normalizeListing(data)
}

export async function createListing(input: {
  groupId: string
  url: string
  title: string
  address: string
  rentLabel: string
  bedrooms: string
  bathrooms: string
  carspaces: string
  description: string
  note: string
}) {
  const userId = await requireUser()
  const inserted = await client()
    .from('listings')
    .insert({
      group_id: input.groupId,
      ...(await locatedListing(input)),
      created_by: userId,
    })
    .select('id')
    .single()
  if (inserted.error) throw inserted.error
  const listingId = text(asRow(inserted.data)?.id)
  if (!listingId) throw new Error('Could not save the listing')

  const note = input.note.trim()
  if (note) {
    const { error } = await client().from('listing_notes').insert({
      listing_id: listingId,
      author_id: userId,
      body: note,
    })
    if (error) {
      await client().from('listings').delete().eq('id', listingId)
      throw error
    }
  }
  return listingId
}

export async function updateListing(
  id: string,
  input: {
    url: string
    title: string
    address: string
    rentLabel: string
    bedrooms: string
    bathrooms: string
    carspaces: string
    description: string
  },
) {
  await requireUser()
  const { error } = await client().from('listings').update(await locatedListing(input)).eq('id', id)
  if (error) throw error
}

export async function saveListingPoint(id: string, latitude: number, longitude: number) {
  await requireUser()
  const { error } = await client().from('listings').update({ latitude, longitude }).eq('id', id)
  if (error) throw error
}

const COMMUTE_COLUMNS = 'id, group_id, label, address, latitude, longitude, created_by, created_at'

export async function listCommutePlaces(groupId: string) {
  const rows = await commuteRows(groupId)
  return rows.map(normalizeCommutePlace)
}

export async function loadTravelPreferences() {
  const userId = await requireUser()
  const { data, error } = await client().from('profiles').select('avoid_modes').eq('id', userId).maybeSingle()
  if (error) throw error
  return modesFrom(asRow(data)?.avoid_modes)
}

export async function saveTravelPreferences(modes: TravelMode[]) {
  const userId = await requireUser()
  const avoidModes = orderModes(modes)
  const { error } = await client().from('profiles').update({ avoid_modes: avoidModes }).eq('id', userId)
  if (error) throw error
  return avoidModes
}

export async function addCommutePlace(input: { groupId: string; label: string; address: string }) {
  const userId = await requireUser()
  const label = input.label.trim()
  const address = input.address.trim()
  if (!label || label.length > 40) throw new Error('Name the place in a few words, like Work or Uni.')
  if (address.length < 3 || address.length > 180) throw new Error('Enter a street address')
  const point = await fetchGeocode(address)
  const row = {
    group_id: input.groupId,
    label,
    address,
    latitude: point.latitude,
    longitude: point.longitude,
    created_by: userId,
  }
  const detailed = await client()
    .from('commute_places')
    .insert(row)
    .select(`${COMMUTE_COLUMNS}, author:profiles!created_by(display_name, avoid_modes)`)
    .single()
  if (!detailed.error) return normalizeCommutePlace(detailed.data)
  if (!/avoid_modes/i.test(detailed.error.message)) throw detailed.error
  const plain = await client()
    .from('commute_places')
    .insert(row)
    .select(`${COMMUTE_COLUMNS}, author:profiles!created_by(display_name)`)
    .single()
  if (plain.error) throw plain.error
  return normalizeCommutePlace(plain.data)
}

export async function deleteCommutePlace(id: string) {
  await requireUser()
  const { error } = await client().from('commute_places').delete().eq('id', id)
  if (error) throw error
}

function normalizeCommutePlace(value: unknown): CommutePlace {
  const row = asRow(value)
  if (!row || typeof row.id !== 'string' || typeof row.label !== 'string' || typeof row.address !== 'string') {
    throw new Error('Could not read that commute place')
  }
  const latitude = optionalNumber(row.latitude)
  const longitude = optionalNumber(row.longitude)
  if (latitude == null || longitude == null) throw new Error('Could not read that commute place')
  return {
    id: row.id,
    group_id: text(row.group_id) ?? '',
    label: row.label,
    address: row.address,
    latitude,
    longitude,
    created_by: text(row.created_by),
    created_at: text(row.created_at) ?? new Date().toISOString(),
    avoidModes: modesFrom(nested(row.author)?.avoid_modes),
    author: authorFrom(row.author),
  }
}

async function commuteRows(groupId: string) {
  const detailed = await client()
    .from('commute_places')
    .select(`${COMMUTE_COLUMNS}, author:profiles!created_by(display_name, avoid_modes)`)
    .eq('group_id', groupId)
    .order('created_at', { ascending: true })
  if (!detailed.error) return asRows(detailed.data)
  if (!/avoid_modes/i.test(detailed.error.message)) throw detailed.error
  const plain = await client()
    .from('commute_places')
    .select(`${COMMUTE_COLUMNS}, author:profiles!created_by(display_name)`)
    .eq('group_id', groupId)
    .order('created_at', { ascending: true })
  if (plain.error) throw plain.error
  return asRows(plain.data)
}

function orderModes(modes: TravelMode[]) {
  return TRAVEL_MODES.map((mode) => mode.id).filter((mode) => modes.includes(mode))
}

function modesFrom(value: unknown): TravelMode[] {
  if (!Array.isArray(value)) return []
  return orderModes(value.filter((mode): mode is TravelMode => TRAVEL_MODES.some((item) => item.id === mode)))
}

export async function deleteListing(id: string) {
  await requireUser()
  const media = await listMedia(id)
  const paths = media.map((item) => item.storage_path)
  if (paths.length > 0) {
    const { error } = await client().storage.from('media').remove(paths)
    if (error) throw error
  }
  const { error } = await client().from('listings').delete().eq('id', id)
  if (error) throw error
}

export async function listMedia(listingId: string) {
  const { data, error } = await client()
    .from('media')
    .select(
      'id, listing_id, group_id, storage_path, kind, area, caption, created_by, created_at, author:profiles!created_by(display_name, avatar_url)',
    )
    .eq('listing_id', listingId)
    .order('created_at', { ascending: true })
  if (error) throw error
  const items = asRows(data).map((row) => normalizeMedia(row, null))
  const urls = await signedUrlMap(items.map((item) => item.storage_path))
  return items.map((item) => ({ ...item, url: urls.get(item.storage_path) ?? null }))
}

function fileKind(type: string): 'photo' | 'video' | null {
  if (type.startsWith('image/')) return 'photo'
  if (type.startsWith('video/')) return 'video'
  return null
}

function inferType(file: File) {
  if (file.type && file.type !== 'application/octet-stream') return file.type
  const extension = file.name.split('.').pop()?.toLowerCase()
  const types: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    heic: 'image/heic',
    heif: 'image/heif',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
  }
  return extension ? (types[extension] ?? '') : ''
}

function extensionFor(file: File, blob: Blob) {
  if (blob.type === 'image/jpeg') return 'jpg'
  const fromName = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (/^[a-z0-9]{1,5}$/.test(fromName)) return fromName === 'jpeg' ? 'jpg' : fromName
  if (blob.type === 'image/png') return 'png'
  if (blob.type === 'image/webp') return 'webp'
  if (blob.type === 'image/gif') return 'gif'
  if (blob.type === 'video/mp4') return 'mp4'
  if (blob.type === 'video/quicktime') return 'mov'
  if (blob.type === 'video/webm') return 'webm'
  return 'bin'
}

export async function uploadMediaFile(input: {
  groupId: string
  listingId: string
  file: File
  area: AreaId
  caption: string
}) {
  const userId = await requireUser()
  const type = inferType(input.file)
  const kind = fileKind(type)
  if (!kind) throw new Error(`${input.file.name} is not a photo or video`)
  if (kind === 'video' && input.file.size > VIDEO_LIMIT) {
    throw new Error('That video is over 100MB. Trim it and try again.')
  }

  const blob = kind === 'photo' ? await compressImage(new File([input.file], input.file.name, { type })) : input.file
  const contentType = blob.type === 'image/jpg' ? 'image/jpeg' : blob.type || type
  const path = `${input.groupId}/${input.listingId}/${crypto.randomUUID()}.${extensionFor(input.file, blob)}`
  const uploaded = await client().storage.from('media').upload(path, blob, {
    contentType,
    upsert: false,
  })
  if (uploaded.error) throw uploaded.error

  const caption = input.caption.trim()
  const inserted = await client().from('media').insert({
    listing_id: input.listingId,
    group_id: input.groupId,
    storage_path: path,
    kind,
    area: input.area,
    caption: caption || null,
    created_by: userId,
  })
  if (inserted.error) {
    await client().storage.from('media').remove([path])
    throw inserted.error
  }
}

export async function updateMedia(id: string, patch: { area: AreaId; caption: string }) {
  await requireUser()
  const caption = patch.caption.trim()
  if (caption.length > 280) throw new Error('Captions can be up to 280 characters')
  const { error } = await client()
    .from('media')
    .update({ area: patch.area, caption: caption || null })
    .eq('id', id)
  if (error) throw error
}

export async function deleteMedia(item: { id: string; storage_path: string }) {
  await requireUser()
  const removed = await client().storage.from('media').remove([item.storage_path])
  if (removed.error) throw removed.error
  const { error } = await client().from('media').delete().eq('id', item.id)
  if (error) throw error
}

export async function listNotes(listingId: string) {
  const { data, error } = await client()
    .from('listing_notes')
    .select('id, listing_id, author_id, body, created_at, author:profiles!author_id(display_name, avatar_url)')
    .eq('listing_id', listingId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return asRows(data).map(normalizeNote)
}

export async function addNote(listingId: string, body: string) {
  const userId = await requireUser()
  const trimmed = body.trim()
  if (!trimmed) throw new Error('Write a note first')
  if (trimmed.length > 4000) throw new Error('Notes can be up to 4000 characters')
  const { error } = await client().from('listing_notes').insert({
    listing_id: listingId,
    author_id: userId,
    body: trimmed,
  })
  if (error) throw error
}

export async function deleteNote(id: string) {
  await requireUser()
  const { error } = await client().from('listing_notes').delete().eq('id', id)
  if (error) throw error
}
