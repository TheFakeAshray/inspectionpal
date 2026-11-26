import { useState } from 'react'
import type { FormEvent } from 'react'
import { formatWhen, personName } from '../lib/format'
import type { Note } from '../lib/types'
import { Avatar } from './Avatar'
import { Banner } from './Banner'

export function Notes({
  notes,
  currentUserId,
  busy,
  error,
  onAdd,
  onDelete,
}: {
  notes: Note[]
  currentUserId: string
  busy: boolean
  error: string | null
  onAdd: (body: string) => Promise<void>
  onDelete: (note: Note) => Promise<void>
}) {
  const [body, setBody] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!body.trim()) return
    try {
      await onAdd(body)
      setBody('')
    } catch {
      // The parent surfaces the error.
    }
  }

  return (
    <section className="stack" aria-labelledby="notes-heading">
      <div className="page-head">
        <h2 id="notes-heading">Notes</h2>
        <p>Anyone in the group can add one.</p>
      </div>
      {notes.length === 0 ? <p className="empty">No notes yet. Leave what the photos can’t show.</p> : null}
      <div className="stack tight">
        {notes.map((note) => {
          const name = personName(note.author?.display_name)
          const mine = note.author_id === currentUserId
          return (
            <article key={note.id} className="note">
              <div className="note-meta">
                <Avatar name={name} url={note.author?.avatar_url} small />
                <div>
                  <strong>{name}</strong>
                  <p>{formatWhen(note.created_at)}</p>
                </div>
                {mine ? (
                  confirmId === note.id ? (
                    <button
                      className="btn danger small"
                      type="button"
                      onClick={() => void onDelete(note).then(() => setConfirmId(null))}
                    >
                      Delete note
                    </button>
                  ) : (
                    <button className="btn ghost small" type="button" onClick={() => setConfirmId(note.id)}>
                      Delete
                    </button>
                  )
                ) : null}
              </div>
              <p className="note-body">{note.body}</p>
            </article>
          )
        })}
      </div>
      <form className="stack" onSubmit={(event) => void submit(event)}>
        <Banner>{error}</Banner>
        <label className="field">
          <span>Add a note</span>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={3}
            maxLength={4000}
            placeholder="Ask about the street, or write what you saw."
          />
        </label>
        {body.length > 3500 ? (
          <p className="status">
            {body.length}/4000
          </p>
        ) : null}
        <div>
          <button className="btn primary" type="submit" disabled={busy || body.trim().length === 0}>
            {busy ? 'Saving…' : 'Add note'}
          </button>
        </div>
      </form>
    </section>
  )
}
