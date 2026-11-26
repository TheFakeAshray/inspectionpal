import type { ReactNode } from 'react'

export function Banner({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p className="banner" role="alert">
      {children}
    </p>
  )
}
