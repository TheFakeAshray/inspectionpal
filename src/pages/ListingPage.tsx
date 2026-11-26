import { useCallback, useEffect, useState } from 'react'
import { ListingPlace } from '../components/ListingPlace'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { Banner } from '../components/Banner'
import { ListingForm } from '../components/ListingForm'
import { MediaGallery } from '../components/MediaGallery'
import { Notes } from '../components/Notes'
import { Shell } from '../components/Shell'
import { UploadDock } from '../components/UploadDock'
import { useAuth } from '../context/AuthContext'
import {
  addNote,
  deleteListing,
  deleteMedia,
  deleteNote,
  getGroup,
  getListing,
  listMedia,
  listNotes,
  updateListing,
  updateMedia,
} from '../lib/api'
import { supabase } from '../lib/supabase'
import { errorText } from '../lib/errors'
import { formatCount, formatWhen, hostname, isUuid, listingTitle, personName } from '../lib/format'
import type { Listing, ListingDraft, MediaItem, Note } from '../lib/types'
import type { AreaId } from '../lib/areas'
import { safeHttpUrl } from '../lib/url'
import { useTitle } from '../lib/useTitle'

export function ListingPage() {
  const { groupId = '', listingId = '' } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const valid = isUuid(groupId) && isUuid(listingId)
  const [listing, setListing] = useState<Listing | null>(null)
  const [media, setMedia] = useState<MediaItem[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [loading, setLoading] = useState(valid)
  const [error, setError] = useState<string | null>(valid ? null : 'That listing link is not valid.')
  const [editing, setEditing] = useState(false)
  const [formBusy, setFormBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [noteBusy, setNoteBusy] = useState(false)
  const [noteError, setNoteError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [ownerId, setOwnerId] = useState<string | null>(null)
  const [groupName, setGroupName] = useState<string | null>(null)
  useTitle(listing ? listingTitle(listing) : 'Listing')

  const refreshMedia = useCallback(async () => {
    setMedia(await listMedia(listingId))
  }, [listingId])

  const refreshNotes = useCallback(async () => {
    setNotes(await listNotes(listingId))
  }, [listingId])

  const load = useCallback(async () => {
    if (!isUuid(listingId)) return
    setLoading(true)
    setError(null)
    try {
      const [nextListing, nextMedia, nextNotes] = await Promise.all([
        getListing(listingId),
        listMedia(listingId),
        listNotes(listingId),
      ])
      const group = await getGroup(nextListing.group_id).catch(() => null)
      setListing(nextListing)
      setMedia(nextMedia)
      setNotes(nextNotes)
      setOwnerId(group?.created_by ?? null)
      setGroupName(group?.name ?? null)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setLoading(false)
    }
  }, [listingId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const realtime = supabase
    if (!realtime || !isUuid(listingId)) return
    const channel = realtime
      .channel(`listing-${listingId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'media', filter: `listing_id=eq.${listingId}` }, () => {
        void refreshMedia().catch((err: unknown) => setError(errorText(err)))
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'listing_notes', filter: `listing_id=eq.${listingId}` },
        () => {
          void refreshNotes().catch((err: unknown) => setError(errorText(err)))
        },
      )
      .subscribe()
    return () => {
      void realtime.removeChannel(channel)
    }
  }, [listingId, refreshMedia, refreshNotes])

  useEffect(() => {
    function onFocus() {
      if (!isUuid(listingId)) return
      void refreshMedia().catch(() => undefined)
      void refreshNotes().catch(() => undefined)
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [listingId, refreshMedia, refreshNotes])

  if (listing && isUuid(groupId) && listing.group_id !== groupId) {
    return <Navigate to={`/g/${listing.group_id}/l/${listing.id}`} replace />
  }

  const href = safeHttpUrl(listing?.url)
  const canDelete = Boolean(user && listing && (listing.created_by === user.id || ownerId === user.id))

  async function onSave(draft: ListingDraft) {
    if (!listing) return
    setFormBusy(true)
    setFormError(null)
    try {
      await updateListing(listing.id, draft)
      setListing(await getListing(listing.id))
      setEditing(false)
    } catch (err) {
      setFormError(errorText(err))
    } finally {
      setFormBusy(false)
    }
  }

  async function onDeleteListing() {
    if (!listing) return
    setFormBusy(true)
    try {
      await deleteListing(listing.id)
      navigate(`/g/${listing.group_id}`)
    } catch (err) {
      setFormError(errorText(err))
      setFormBusy(false)
    }
  }

  return (
    <Shell
      back={{ to: `/g/${listing?.group_id ?? groupId}`, label: groupName ?? 'Your groups' }}
      dock={
        listing ? (
          <UploadDock
            groupId={listing.group_id}
            listingId={listing.id}
            onUploaded={async () => {
              try {
                await refreshMedia()
              } catch (err) {
                setError(errorText(err))
              }
            }}
          />
        ) : null
      }
    >
      {loading ? <p className="status">Loading the inspection…</p> : null}
      <Banner>{error}</Banner>
      {listing ? (
        <>
          <header className="page-head">
            <h1>{listing.address || listingTitle(listing)}</h1>
            {listing.title && listing.address && listing.title !== listing.address ? (
              <p className="meta">{listing.title}</p>
            ) : null}
            <div className="stat-row">
              <div>
                <strong>{listing.rent_label || '—'}</strong>
                <span>rent</span>
              </div>
              <div>
                <strong>{listing.bedrooms == null ? '—' : listing.bedrooms === 0 ? 'Studio' : formatCount(listing.bedrooms)}</strong>
                <span>{listing.bedrooms === 0 ? 'home' : 'bed'}</span>
              </div>
              <div>
                <strong>{listing.bathrooms == null ? '—' : formatCount(listing.bathrooms)}</strong>
                <span>bath</span>
              </div>
              <div>
                <strong>{listing.carspaces == null ? '—' : formatCount(listing.carspaces)}</strong>
                <span>car</span>
              </div>
            </div>
            <p className="meta">
              Added by {personName(listing.author?.display_name)} · {formatWhen(listing.created_at)}
              {href ? (
                <>
                  {' '}
                  ·{' '}
                  <a href={href} target="_blank" rel="noreferrer">
                    {hostname(listing.url)}
                  </a>
                </>
              ) : null}
            </p>
            <div>
              <button className="btn ghost" type="button" onClick={() => setEditing((open) => !open)}>
                {editing ? 'Close details' : 'Edit details'}
              </button>
            </div>
          </header>
          {editing ? (
            <div className="stack">
              <ListingForm
                initial={{
                  url: listing.url,
                  title: listing.title ?? '',
                  address: listing.address ?? '',
                  rentLabel: listing.rent_label ?? '',
                  bedrooms: listing.bedrooms == null ? '' : formatCount(listing.bedrooms),
                  bathrooms: listing.bathrooms == null ? '' : formatCount(listing.bathrooms),
                  carspaces: listing.carspaces == null ? '' : formatCount(listing.carspaces),
                  description: listing.description ?? '',
                  note: '',
                }}
                submitLabel="Save listing"
                busy={formBusy}
                error={formError}
                showNote={false}
                onSubmit={onSave}
                onCancel={() => setEditing(false)}
              />
              {canDelete ? (
                confirmDelete ? (
                  <button className="btn danger" type="button" disabled={formBusy} onClick={() => void onDeleteListing()}>
                    Delete listing, photos, and notes
                  </button>
                ) : (
                  <button className="btn danger" type="button" onClick={() => setConfirmDelete(true)}>
                    Delete this listing
                  </button>
                )
              ) : null}
            </div>
          ) : null}
          <ListingPlace
            listing={listing}
            onPoint={(latitude, longitude) => {
              setListing((current) => (current ? { ...current, latitude, longitude } : current))
            }}
          >
            <MediaGallery
              media={media}
              currentUserId={user?.id ?? ''}
              onUpdate={async (item, patch: { area: AreaId; caption: string }) => {
                await updateMedia(item.id, patch)
                await refreshMedia()
              }}
              onDelete={async (item) => {
                await deleteMedia(item)
                await refreshMedia()
              }}
            />
          </ListingPlace>
          {listing.description ? (
            <section className="card stack tight">
              <h2>Listing description</h2>
              <p className="description">{listing.description}</p>
            </section>
          ) : null}
          <Notes
            notes={notes}
            currentUserId={user?.id ?? ''}
            busy={noteBusy}
            error={noteError}
            onAdd={async (body) => {
              setNoteBusy(true)
              setNoteError(null)
              try {
                await addNote(listing.id, body)
                await refreshNotes()
              } catch (err) {
                setNoteError(errorText(err))
                throw err
              } finally {
                setNoteBusy(false)
              }
            }}
            onDelete={async (note) => {
              setNoteError(null)
              try {
                await deleteNote(note.id)
                await refreshNotes()
              } catch (err) {
                setNoteError(errorText(err))
              }
            }}
          />
        </>
      ) : null}
      {!loading && error ? (
        <div>
          <button className="btn ghost" type="button" onClick={() => void load()}>
            Try again
          </button>
        </div>
      ) : null}
    </Shell>
  )
}
