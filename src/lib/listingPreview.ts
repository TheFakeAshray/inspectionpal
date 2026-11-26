export type ListingPreview = {
  title: string | null
  address: string | null
  description: string | null
  bedrooms: number | null
  bathrooms: number | null
  carspaces: number | null
  rentLabel: string | null
  warning: string | null
}

export async function fetchListingPreview(url: string): Promise<ListingPreview> {
  const response = await fetch(`/api/listing?url=${encodeURIComponent(url)}`)
  const body = (await response.json().catch(() => null)) as (ListingPreview & { error?: string }) | null
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('Reading a listing works while the app is running on this computer.')
    }
    throw new Error(body?.error || 'Could not read that listing')
  }
  if (!body) throw new Error('Could not read that listing')
  return body
}
