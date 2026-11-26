import type { AreaId } from './areas'
import type { TravelMode } from './travel'

export type Profile = {
  id: string
  display_name: string | null
  avatar_url: string | null
  created_at: string
}

export type Group = {
  id: string
  name: string
  invite_code: string
  created_by: string | null
  created_at: string
}

export type GroupSummary = Group & {
  role: 'owner' | 'member'
}

export type Member = {
  role: 'owner' | 'member'
  profile: {
    id: string
    display_name: string | null
    avatar_url: string | null
  }
}

export type Author = {
  display_name: string | null
  avatar_url: string | null
}

export type Listing = {
  id: string
  group_id: string
  url: string
  title: string | null
  address: string | null
  rent_label: string | null
  bedrooms: number | null
  bathrooms: number | null
  carspaces: number | null
  description: string | null
  latitude: number | null
  longitude: number | null
  created_by: string | null
  created_at: string
  photo_count: number
  video_count: number
  note_count: number
  cover_path: string | null
  cover_url: string | null
  author: Author | null
}

export type MediaItem = {
  id: string
  listing_id: string
  group_id: string
  storage_path: string
  kind: 'photo' | 'video'
  area: AreaId
  caption: string | null
  created_by: string | null
  created_at: string
  author: Author | null
  url: string | null
}

export type Note = {
  id: string
  listing_id: string
  author_id: string | null
  body: string
  created_at: string
  author: Author | null
}

export type CommutePlace = {
  id: string
  group_id: string
  label: string
  address: string
  latitude: number
  longitude: number
  created_by: string | null
  created_at: string
  avoidModes: TravelMode[]
  author: Author | null
}

export type ListingDraft = {
  url: string
  title: string
  address: string
  rentLabel: string
  bedrooms: string
  bathrooms: string
  carspaces: string
  description: string
  note: string
}
