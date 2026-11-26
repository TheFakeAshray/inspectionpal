import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { GoogleButton } from '../components/GoogleButton'
import { Banner } from '../components/Banner'
import { useAuth } from '../context/AuthContext'
import { errorText } from '../lib/errors'
import { useTitle } from '../lib/useTitle'

export function LoginPage() {
  const { user, loading, signInWithGoogle } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useTitle('Sign in')

  if (loading) return <p className="status pad">Checking your session…</p>
  if (user) return <Navigate to="/" replace />

  return (
    <div className="login">
      <svg className="watermark" viewBox="0 0 64 64" aria-hidden="true">
        <path fill="currentColor" d="M6 30 32 10l26 20v4H6z" />
        <path fill="currentColor" d="M14 32h36v22H14z" />
        <path fill="currentColor" d="M28 40h8v14h-8z" opacity="0.45" />
      </svg>
      <div className="login-inner stack">
        <p className="eyebrow">inspection pal</p>
        <h1>Go to the inspection. The rest of the flat can look the same day.</h1>
        <p className="lede">Photos, videos, and notes for one group of future flatmates. Private to the people you invite.</p>
        <Banner>{error}</Banner>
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
        <ul className="points">
          <li>Sign in with Google, then make a group or join with a code.</li>
          <li>Paste a listing link and upload photos and videos by room.</li>
          <li>Anyone in the group can leave notes.</li>
        </ul>
      </div>
    </div>
  )
}
