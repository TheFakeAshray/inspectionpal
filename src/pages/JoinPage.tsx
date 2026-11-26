import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Banner } from '../components/Banner'
import { GoogleButton } from '../components/GoogleButton'
import { useAuth } from '../context/AuthContext'
import { joinGroup } from '../lib/api'
import { errorText } from '../lib/errors'
import { PENDING_JOIN_KEY, parseInvite } from '../lib/invite'
import { useTitle } from '../lib/useTitle'

export function JoinPage() {
  const params = useParams()
  const invite = parseInvite(params.code ?? '')
  const navigate = useNavigate()
  const { user, loading, signInWithGoogle } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useTitle('Join a group')

  useEffect(() => {
    if (invite.length === 6) sessionStorage.setItem(PENDING_JOIN_KEY, invite)
  }, [invite])

  useEffect(() => {
    if (!user || invite.length !== 6) return
    let active = true
    joinGroup(invite)
      .then((id) => {
        sessionStorage.removeItem(PENDING_JOIN_KEY)
        if (active) navigate(`/g/${id}`, { replace: true })
      })
      .catch((err: unknown) => {
        if (active) setError(errorText(err))
      })
    return () => {
      active = false
    }
  }, [invite, navigate, user])

  return (
    <div className="login">
      <div className="login-inner stack">
        <p className="eyebrow">Invite</p>
        <h1>{invite.length === 6 ? `Join with ${invite}` : 'That invite link is not valid.'}</h1>
        <Banner>{error}</Banner>
        {loading ? <p className="status">Checking your session…</p> : null}
        {!loading && !user && invite.length === 6 ? (
          <>
            <p className="lede">Sign in with Google and you’ll land in the group.</p>
            <GoogleButton
              busy={busy}
              onClick={() => {
                setBusy(true)
                setError(null)
                void signInWithGoogle().catch((err: unknown) => {
                  setError(errorText(err))
                  setBusy(false)
                })
              }}
            />
          </>
        ) : null}
        {!loading && user && invite.length === 6 && !error ? <p className="status">Joining the group…</p> : null}
      </div>
    </div>
  )
}
