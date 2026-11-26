import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Banner } from '../components/Banner'
import { Shell } from '../components/Shell'
import { useAuth } from '../context/AuthContext'
import { createGroup, joinGroup, listMyGroups } from '../lib/api'
import { errorText } from '../lib/errors'
import { formatWhen } from '../lib/format'
import { PENDING_JOIN_KEY, parseInvite } from '../lib/invite'
import type { GroupSummary } from '../lib/types'
import { useTitle } from '../lib/useTitle'

export function GroupsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [groups, setGroups] = useState<GroupSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'create' | 'join' | null>(null)
  useTitle('Your groups')

  async function load() {
    setLoading(true)
    setError(null)
    try {
      setGroups(await listMyGroups())
    } catch (err) {
      setError(errorText(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!user) return
    const pending = sessionStorage.getItem(PENDING_JOIN_KEY)
    if (!pending) {
      void load()
      return
    }
    sessionStorage.removeItem(PENDING_JOIN_KEY)
    joinGroup(pending)
      .then((id) => navigate(`/g/${id}`, { replace: true }))
      .catch((err: unknown) => {
        setError(errorText(err))
        void load()
      })
  }, [navigate, user])

  async function onCreate(event: FormEvent) {
    event.preventDefault()
    setBusy('create')
    setError(null)
    try {
      const id = await createGroup(name)
      navigate(`/g/${id}`)
    } catch (err) {
      setError(errorText(err))
      setBusy(null)
    }
  }

  async function onJoin(event: FormEvent) {
    event.preventDefault()
    const invite = parseInvite(code)
    if (invite.length !== 6) {
      setError('Enter the 6 character invite code, or paste the invite link.')
      return
    }
    setBusy('join')
    setError(null)
    try {
      const id = await joinGroup(invite)
      navigate(`/g/${id}`)
    } catch (err) {
      setError(errorText(err))
      setBusy(null)
    }
  }

  return (
    <Shell>
      <header className="page-head">
        <h1>Your groups</h1>
        <p className="lede">One group for the people you want to live with.</p>
      </header>
      <Banner>{error}</Banner>
      <div className="split">
        <form className="band" onSubmit={(event) => void onCreate(event)}>
          <h2>Start a group</h2>
          <label className="field">
            <span>Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Our next flat"
              maxLength={80}
              required
            />
          </label>
          <div>
            <button className="btn primary" type="submit" disabled={busy !== null || name.trim().length < 2}>
              {busy === 'create' ? 'Creating…' : 'Create group'}
            </button>
          </div>
        </form>
        <form className="band" onSubmit={(event) => void onJoin(event)}>
          <h2>Join with a code</h2>
          <label className="field">
            <span>Code or invite link</span>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="H7K2MP"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
            />
          </label>
          <div>
            <button className="btn ghost" type="submit" disabled={busy !== null || parseInvite(code).length !== 6}>
              {busy === 'join' ? 'Joining…' : 'Join group'}
            </button>
          </div>
        </form>
      </div>
      {loading ? <p className="status">Loading groups…</p> : null}
      {!loading && groups.length === 0 ? (
        <p className="empty">No groups yet. Start one, then send the invite link to your flatmates.</p>
      ) : null}
      <div className="rows">
        {groups.map((group) => (
          <Link key={group.id} className="row" to={`/g/${group.id}`}>
            <div className="room-head">
              <h2>{group.name}</h2>
              <span>{group.role === 'owner' ? 'Owner' : 'Member'}</span>
            </div>
            <p className="meta">
              Code {group.invite_code} · Started {formatWhen(group.created_at)}
            </p>
          </Link>
        ))}
      </div>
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
