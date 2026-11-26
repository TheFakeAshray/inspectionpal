import { useEffect, useRef, useState } from 'react'
import { AREAS, isAreaId, type AreaId } from '../lib/areas'
import { uploadMediaFile } from '../lib/api'
import { errorText } from '../lib/errors'
import { LAST_AREA_KEY } from '../lib/invite'
import { Banner } from './Banner'

type Pending = {
  id: string
  file: File
  preview: string
  kind: 'photo' | 'video'
  status: 'queued' | 'uploading' | 'done' | 'error'
  error?: string
}

const BATCH_LIMIT = 24

function storedArea(): AreaId {
  const stored = sessionStorage.getItem(LAST_AREA_KEY)
  return isAreaId(stored) ? stored : 'exterior'
}

function inferKind(file: File): 'photo' | 'video' | null {
  if (file.type.startsWith('image/')) return 'photo'
  if (file.type.startsWith('video/')) return 'video'
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (!extension) return null
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'].includes(extension)) return 'photo'
  if (['mp4', 'mov', 'webm'].includes(extension)) return 'video'
  return null
}

async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let next = 0
  async function run() {
    while (next < items.length) {
      const index = next
      next += 1
      await worker(items[index])
    }
  }
  const runners = Array.from({ length: Math.min(limit, items.length) }, () => run())
  await Promise.all(runners)
}

export function UploadDock({
  groupId,
  listingId,
  onUploaded,
}: {
  groupId: string
  listingId: string
  onUploaded: () => Promise<void>
}) {
  const cameraRef = useRef<HTMLInputElement>(null)
  const libraryRef = useRef<HTMLInputElement>(null)
  const [area, setArea] = useState<AreaId>(storedArea)
  const [caption, setCaption] = useState('')
  const [queue, setQueue] = useState<Pending[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const queueRef = useRef(queue)
  queueRef.current = queue

  useEffect(
    () => () => {
      for (const item of queueRef.current) URL.revokeObjectURL(item.preview)
    },
    [],
  )

  function addFiles(list: FileList | null) {
    if (!list || busy) return
    const incoming = Array.from(list)
    const accepted: Pending[] = []
    let skipped = 0
    for (const file of incoming) {
      const kind = inferKind(file)
      if (!kind) {
        skipped += 1
        continue
      }
      accepted.push({
        id: crypto.randomUUID(),
        file,
        preview: URL.createObjectURL(file),
        kind,
        status: 'queued',
      })
    }
    const room = BATCH_LIMIT - queue.length
    const next = accepted.slice(0, Math.max(room, 0))
    for (const extra of accepted.slice(next.length)) URL.revokeObjectURL(extra.preview)
    setQueue((current) => [...current, ...next])
    const dropped = accepted.length - next.length
    if (skipped || dropped) {
      const parts = []
      if (skipped) parts.push(`${skipped} ${skipped === 1 ? 'file was' : 'files were'} not a photo or video`)
      if (dropped) parts.push(`only ${BATCH_LIMIT} files can be queued at once`)
      setMessage(parts.join(', '))
    } else {
      setMessage(null)
    }
  }

  function clearQueue() {
    for (const item of queue) URL.revokeObjectURL(item.preview)
    setQueue([])
    setCaption('')
  }

  async function upload() {
    if (queue.length === 0 || busy) return
    setBusy(true)
    setMessage(null)
    sessionStorage.setItem(LAST_AREA_KEY, area)
    const snapshot = queue
    const chosenArea = area
    const chosenCaption = caption
    let saved = false
    await runPool(snapshot, 2, async (item) => {
      setQueue((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status: 'uploading' } : entry)))
      try {
        await uploadMediaFile({
          groupId,
          listingId,
          file: item.file,
          area: chosenArea,
          caption: chosenCaption,
        })
        saved = true
        setQueue((current) => current.map((entry) => (entry.id === item.id ? { ...entry, status: 'done' } : entry)))
      } catch (err) {
        const text = errorText(err)
        setQueue((current) =>
          current.map((entry) => (entry.id === item.id ? { ...entry, status: 'error', error: text } : entry)),
        )
      }
    })
    if (saved) {
      try {
        await onUploaded()
      } catch (err) {
        setMessage(errorText(err))
      }
    }
    setQueue((current) => {
      const keep = current.filter((item) => item.status === 'error')
      for (const item of current) {
        if (item.status !== 'error') URL.revokeObjectURL(item.preview)
      }
      return keep
    })
    if (saved) setCaption('')
    setBusy(false)
  }

  const queued = queue.filter((item) => item.status !== 'done')

  return (
    <div
      className="upload-dock"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        addFiles(event.dataTransfer.files)
      }}
    >
      <div className="upload-dock-inner">
        {queued.length > 0 ? (
          <div className="queue stack">
            <Banner>{message}</Banner>
            <div className="chips" role="radiogroup" aria-label="Room for these files">
              {AREAS.map((option) => (
                <button
                  key={option.id}
                  className={option.id === area ? 'chip active' : 'chip'}
                  type="button"
                  role="radio"
                  aria-checked={option.id === area}
                  onClick={() => setArea(option.id)}
                  disabled={busy}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <label className="field">
              <span>Caption for this batch</span>
              <input
                value={caption}
                onChange={(event) => setCaption(event.target.value)}
                maxLength={280}
                placeholder="Optional, applies to every file in this batch"
                disabled={busy}
              />
            </label>
            <div className="thumbs">
              {queued.map((item) => (
                <div key={item.id} className="queue-item">
                  {item.kind === 'photo' ? <img src={item.preview} alt="" /> : <span>Video</span>}
                  <p>
                    {item.status === 'uploading'
                      ? 'Uploading…'
                      : item.status === 'error'
                        ? item.error
                        : item.kind === 'video'
                          ? `${(item.file.size / (1024 * 1024)).toFixed(1)} MB`
                          : 'Ready'}
                  </p>
                </div>
              ))}
            </div>
            <div className="row-actions">
              <button className="btn primary" type="button" onClick={() => void upload()} disabled={busy}>
                {busy ? 'Uploading…' : `Upload ${queued.length} ${queued.length === 1 ? 'file' : 'files'}`}
              </button>
              <button className="btn ghost" type="button" onClick={clearQueue} disabled={busy}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <Banner>{message}</Banner>
            <div className="dock-actions">
              <button className="btn primary" type="button" onClick={() => cameraRef.current?.click()}>
                Camera
              </button>
              <button className="btn ghost" type="button" onClick={() => libraryRef.current?.click()}>
                Add photos or videos
              </button>
            </div>
          </>
        )}
        <input
          ref={cameraRef}
          className="visually-hidden"
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(event) => {
            addFiles(event.target.files)
            event.target.value = ''
          }}
        />
        <input
          ref={libraryRef}
          className="visually-hidden"
          type="file"
          accept="image/*,video/*"
          multiple
          onChange={(event) => {
            addFiles(event.target.files)
            event.target.value = ''
          }}
        />
      </div>
    </div>
  )
}
