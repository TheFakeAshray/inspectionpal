import { useState } from 'react'
import { initial } from '../lib/format'

export function Avatar({ name, url, small = false }: { name: string; url?: string | null; small?: boolean }) {
  const [failed, setFailed] = useState(false)
  const className = small ? 'avatar small' : 'avatar'
  if (url && !failed) {
    return (
      <img
        className={className}
        src={url}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    )
  }
  return (
    <span className={`${className} fallback`} aria-hidden="true">
      {initial(name)}
    </span>
  )
}
