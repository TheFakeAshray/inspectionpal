import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { errorText } from '../lib/errors'
import { formatCount } from '../lib/format'
import { fetchListingPreview, type ListingPreview } from '../lib/listingPreview'
import { splitSharedListing } from '../lib/share'
import type { ListingDraft } from '../lib/types'
import { normalizeUrl } from '../lib/url'
import { Banner } from './Banner'

const EMPTY: ListingDraft = {
  url: '',
  title: '',
  address: '',
  rentLabel: '',
  bedrooms: '',
  bathrooms: '',
  carspaces: '',
  description: '',
  note: '',
}

export function ListingForm({
  initial = EMPTY,
  submitLabel,
  busy,
  error,
  showNote,
  bare = false,
  onSubmit,
  onCancel,
}: {
  initial?: ListingDraft
  submitLabel: string
  busy: boolean
  error: string | null
  showNote: boolean
  bare?: boolean
  onSubmit: (draft: ListingDraft) => Promise<void>
  onCancel?: () => void
}) {
  const [url, setUrl] = useState(initial.url)
  const [title, setTitle] = useState(initial.title)
  const [address, setAddress] = useState(initial.address)
  const [rentLabel, setRentLabel] = useState(initial.rentLabel)
  const [bedrooms, setBedrooms] = useState(initial.bedrooms)
  const [bathrooms, setBathrooms] = useState(initial.bathrooms)
  const [carspaces, setCarspaces] = useState(initial.carspaces)
  const [description, setDescription] = useState(initial.description)
  const [note, setNote] = useState(initial.note)
  const [localError, setLocalError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const lastRead = useRef(initial.url)
  const inflight = useRef<{ url: string; promise: Promise<ListingPreview> } | null>(null)
  const urlRef = useRef(initial.url)
  const addressRef = useRef(initial.address)

  function setUrlValue(value: string) {
    urlRef.current = value
    setUrl(value)
  }

  function setAddressValue(value: string) {
    addressRef.current = value
    setAddress(value)
  }

  function applySharedText(raw: string) {
    const split = splitSharedListing(raw)
    if (!split) {
      setUrlValue(raw)
      return
    }
    setUrlValue(split.url)
    if (split.address) {
      setAddressValue(split.address)
      setLocalError(null)
      setNotice('Address taken from the share.')
    }
  }

  function draftFromState(nextUrl = urlRef.current): ListingDraft {
    return {
      url: nextUrl,
      title,
      address: addressRef.current,
      rentLabel,
      bedrooms,
      bathrooms,
      carspaces,
      description,
      note,
    }
  }

  function applyPreview(current: ListingDraft, preview: ListingPreview, overwrite: boolean): ListingDraft {
    const take = (value: string, next: string | null) => (next && (overwrite || !value.trim()) ? next : value)
    const takeCount = (value: string, next: number | null) =>
      next != null && (overwrite || !value.trim()) ? formatCount(next) : value
    const next = {
      ...current,
      title: take(current.title, preview.title),
      address: take(current.address, preview.address),
      rentLabel: take(current.rentLabel, preview.rentLabel),
      bedrooms: takeCount(current.bedrooms, preview.bedrooms),
      bathrooms: takeCount(current.bathrooms, preview.bathrooms),
      carspaces: takeCount(current.carspaces, preview.carspaces),
      description: take(current.description, preview.description),
    }
    setTitle(next.title)
    setAddressValue(next.address)
    setRentLabel(next.rentLabel)
    setBedrooms(next.bedrooms)
    setBathrooms(next.bathrooms)
    setCarspaces(next.carspaces)
    setDescription(next.description)
    return next
  }

  async function loadPreview(target: string) {
    if (inflight.current?.url === target) return inflight.current.promise
    const promise = fetchListingPreview(target).finally(() => {
      if (inflight.current?.promise === promise) inflight.current = null
    })
    inflight.current = { url: target, promise }
    return promise
  }

  async function read(current: ListingDraft, overwrite: boolean) {
    const nextUrl = normalizeUrl(current.url)
    setReading(true)
    setLocalError(null)
    setNotice(null)
    try {
      const preview = await loadPreview(nextUrl)
      lastRead.current = nextUrl
      const next = applyPreview({ ...current, url: nextUrl }, preview, overwrite)
      if (preview.warning) {
        setLocalError(
          addressRef.current.trim()
            ? 'That site blocked the listing details. Beds, baths, car spaces, and the description still need to be typed in.'
            : preview.warning,
        )
      }
      else if (preview.address || preview.description || preview.bedrooms != null) {
        setNotice('Filled from the listing. Change anything that looks off.')
      }
      return next
    } catch (err) {
      setLocalError(errorText(err))
      return { ...current, url: nextUrl }
    } finally {
      setReading(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setLocalError(null)
    try {
      let next = draftFromState(normalizeUrl(url))
      if (next.url !== lastRead.current) next = await read(next, true)
      await onSubmit(next)
    } catch (err) {
      setLocalError(errorText(err))
    }
  }

  return (
    <form className={bare ? 'band' : 'card stack'} onSubmit={(event) => void submit(event)} noValidate>
      <Banner>{localError || error}</Banner>
      <label className="field">
        <span>Listing link</span>
        <input
          value={url}
          onChange={(event) => applySharedText(event.target.value)}
          onPaste={(event) => {
            const text = event.clipboardData.getData('text/plain')
            if (!splitSharedListing(text)?.address) return
            event.preventDefault()
            applySharedText(text)
          }}
          onBlur={() => {
            const current = draftFromState()
            try {
              if (normalizeUrl(current.url) !== lastRead.current) void read(current, true)
            } catch {
              setLocalError(null)
            }
          }}
          type="text"
          inputMode="url"
          autoComplete="url"
          required
          placeholder="Paste a link, or a share from the realestate app"
          maxLength={4000}
        />
      </label>
      <div className="row-actions">
        <button
          className="btn ghost"
          type="button"
          disabled={reading || busy || url.trim().length === 0}
          onClick={() => void read(draftFromState(), true)}
        >
          {reading ? 'Reading the listing…' : 'Read listing'}
        </button>
      </div>
      {notice ? <p className="meta">{notice}</p> : null}
      <label className="field">
        <span>Title</span>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Courtyard apartment in Newtown"
          maxLength={140}
        />
      </label>
      <div className="split">
        <label className="field">
          <span>Address</span>
          <input
            value={address}
            onChange={(event) => setAddressValue(event.target.value)}
            placeholder="12 Example St, Newtown"
            maxLength={180}
            autoComplete="street-address"
          />
        </label>
        <label className="field">
          <span>Weekly rent</span>
          <input
            value={rentLabel}
            onChange={(event) => setRentLabel(event.target.value)}
            placeholder="$650"
            maxLength={40}
          />
        </label>
      </div>
      <div className="facts">
        <label className="field">
          <span>Beds</span>
          <input
            value={bedrooms}
            onChange={(event) => setBedrooms(event.target.value)}
            inputMode="decimal"
            placeholder="2"
            maxLength={4}
          />
        </label>
        <label className="field">
          <span>Baths</span>
          <input
            value={bathrooms}
            onChange={(event) => setBathrooms(event.target.value)}
            inputMode="decimal"
            placeholder="1"
            maxLength={4}
          />
        </label>
        <label className="field">
          <span>Car spaces</span>
          <input
            value={carspaces}
            onChange={(event) => setCarspaces(event.target.value)}
            inputMode="decimal"
            placeholder="1"
            maxLength={4}
          />
        </label>
      </div>
      <label className="field">
        <span>Listing description</span>
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Filled from the listing when the link can be read."
          rows={5}
          maxLength={8000}
        />
      </label>
      {showNote ? (
        <label className="field">
          <span>Note from the inspection</span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Street noise, mould in the bathroom, landlord on site…"
            rows={3}
            maxLength={4000}
          />
        </label>
      ) : null}
      <div className="row-actions">
        <button className="btn primary" type="submit" disabled={busy || reading || url.trim().length === 0}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        {onCancel ? (
          <button className="btn ghost" type="button" onClick={onCancel} disabled={busy || reading}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  )
}
