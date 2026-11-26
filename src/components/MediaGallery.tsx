import { useEffect, useRef, useState } from 'react'
import { AREAS, type AreaId } from '../lib/areas'
import { errorText } from '../lib/errors'
import { formatWhen, personName } from '../lib/format'
import type { MediaItem } from '../lib/types'
import { Avatar } from './Avatar'
import { Banner } from './Banner'

export function MediaGallery({
  media,
  currentUserId,
  onUpdate,
  onDelete,
}: {
  media: MediaItem[]
  currentUserId: string
  onUpdate: (item: MediaItem, patch: { area: AreaId; caption: string }) => Promise<void>
  onDelete: (item: MediaItem) => Promise<void>
}) {
  const ordered = AREAS.flatMap((area) => media.filter((item) => item.area === area.id))
  const [activeId, setActiveId] = useState<string | null>(null)
  const active = ordered.find((item) => item.id === activeId) ?? null
  const activeIndex = active ? ordered.findIndex((item) => item.id === active.id) : -1

  function step(direction: number) {
    if (ordered.length === 0 || activeIndex < 0) return
    const next = ordered[(activeIndex + direction + ordered.length) % ordered.length]
    setActiveId(next.id)
  }

  return (
    <div className="stack">
      {media.length === 0 ? (
        <p className="empty">No photos yet. Add some and tag the room so they stay organised.</p>
      ) : (
        <>
          <div className="chips" role="navigation" aria-label="Rooms">
            {AREAS.flatMap((area) => {
              const count = media.filter((item) => item.area === area.id).length
              if (count === 0) return []
              return [
                <a key={area.id} className="chip" href={`#room-${area.id}`}>
                  {area.label}
                  <span>{count}</span>
                </a>,
              ]
            })}
          </div>
          {AREAS.map((area) => {
            const items = media.filter((item) => item.area === area.id)
            if (items.length === 0) return null
            return (
              <section key={area.id} id={`room-${area.id}`} className="room stack tight">
                <div className="room-head">
                  <h2>{area.label}</h2>
                  <span>{items.length}</span>
                </div>
                <div className="media-grid">
                  {items.map((item) =>
                    item.kind === 'video' ? (
                      <article key={item.id} className="video-card">
                        {item.url ? (
                          <video src={item.url} controls playsInline preload="metadata" />
                        ) : (
                          <p className="empty">Video unavailable</p>
                        )}
                        <div className="video-meta">
                          <p>{item.caption || 'Video'}</p>
                          <button className="btn ghost small" type="button" onClick={() => setActiveId(item.id)}>
                            Details
                          </button>
                        </div>
                      </article>
                    ) : (
                      <button
                        key={item.id}
                        className="thumb-button"
                        type="button"
                        onClick={() => setActiveId(item.id)}
                      >
                        {item.url ? (
                          <img src={item.url} alt={item.caption || `${area.label} photo`} />
                        ) : (
                          <span className="cover-fallback">Photo</span>
                        )}
                      </button>
                    ),
                  )}
                </div>
              </section>
            )
          })}
        </>
      )}
      {active ? (
        <Lightbox
          item={active}
          canDelete={active.created_by === currentUserId}
          onClose={() => setActiveId(null)}
          onStep={step}
          onUpdate={onUpdate}
          onDelete={async (item) => {
            await onDelete(item)
            setActiveId(null)
          }}
        />
      ) : null}
    </div>
  )
}

function Lightbox({
  item,
  canDelete,
  onClose,
  onStep,
  onUpdate,
  onDelete,
}: {
  item: MediaItem
  canDelete: boolean
  onClose: () => void
  onStep: (direction: number) => void
  onUpdate: (item: MediaItem, patch: { area: AreaId; caption: string }) => Promise<void>
  onDelete: (item: MediaItem) => Promise<void>
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [area, setArea] = useState<AreaId>(item.area)
  const [caption, setCaption] = useState(item.caption ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const name = personName(item.author?.display_name)

  useEffect(() => {
    setArea(item.area)
    setCaption(item.caption ?? '')
    setError(null)
    setConfirmDelete(false)
  }, [item])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || dialog.open) return
    dialog.showModal()
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return
      }
      if (event.key === 'ArrowRight') onStep(1)
      if (event.key === 'ArrowLeft') onStep(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onStep])

  return (
    <dialog
      ref={dialogRef}
      className="lightbox"
      aria-label="Inspection file"
      onClose={onClose}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return
        const dialog = dialogRef.current
        if (dialog?.open) dialog.close()
      }}
    >
      <div className="lightbox-frame">
        {item.kind === 'video' && item.url ? (
          <video src={item.url} controls playsInline autoPlay />
        ) : item.url ? (
          <img src={item.url} alt={item.caption || 'Inspection photo'} />
        ) : (
          <p className="empty">This file has no preview.</p>
        )}
        <div className="lightbox-bar stack">
          <div className="note-meta">
            <Avatar name={name} url={item.author?.avatar_url} small />
            <div>
              <strong>{name}</strong>
              <p>{formatWhen(item.created_at)}</p>
            </div>
          </div>
          <Banner>{error}</Banner>
          <div className="split">
            <label className="field">
              <span>Room</span>
              <select value={area} onChange={(event) => setArea(event.target.value as AreaId)}>
                {AREAS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Caption</span>
              <input value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={280} />
            </label>
          </div>
          <div className="row-actions">
            <button className="btn ghost" type="button" onClick={() => onStep(-1)}>
              Previous
            </button>
            <button className="btn ghost" type="button" onClick={() => onStep(1)}>
              Next
            </button>
            <button
              className="btn primary"
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true)
                setError(null)
                void onUpdate(item, { area, caption })
                  .catch((err: unknown) => setError(errorText(err)))
                  .finally(() => setBusy(false))
              }}
            >
              {busy ? 'Saving…' : 'Save details'}
            </button>
            {canDelete ? (
              confirmDelete ? (
                <button
                  className="btn danger"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true)
                    void onDelete(item).catch((err: unknown) => {
                      setError(errorText(err))
                      setBusy(false)
                    })
                  }}
                >
                  Confirm delete
                </button>
              ) : (
                <button className="btn danger" type="button" onClick={() => setConfirmDelete(true)}>
                  Delete
                </button>
              )
            ) : null}
            <button
              className="btn ghost"
              type="button"
              onClick={() => {
                const dialog = dialogRef.current
                if (dialog?.open) dialog.close()
                else onClose()
              }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </dialog>
  )
}
