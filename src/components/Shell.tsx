import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { errorText } from '../lib/errors'
import { personName } from '../lib/format'
import { Avatar } from './Avatar'
import { Banner } from './Banner'

export function Shell({
  children,
  back,
  dock,
}: {
  children: ReactNode
  back?: { to: string; label: string }
  dock?: ReactNode
}) {
  const { profile, user, signOut } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const name = personName(profile?.display_name ?? user?.email?.split('@')[0])

  return (
    <div className={dock ? 'app with-dock' : 'app'}>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="topbar">
        <div className="brand">
          {back ? (
            <Link className="back" to={back.to}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path d="M11.5 3.5 L6 9 l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
              </svg>
              <span>{back.label}</span>
            </Link>
          ) : (
            <Link to="/" className="wordmark">
              inspection<span className="logo-pal">pal</span>
            </Link>
          )}
        </div>
        <div className="who">
          <Avatar name={name} url={profile?.avatar_url} />
          <button
            className="btn ghost small"
            type="button"
            onClick={() => {
              void signOut().catch((err: unknown) => setError(errorText(err)))
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <main id="content" className="stack">
        <Banner>{error}</Banner>
        {children}
      </main>
      {dock}
    </div>
  )
}
