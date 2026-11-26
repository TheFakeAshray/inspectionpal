import { useEffect } from 'react'

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Inspection Pal` : 'Inspection Pal'
    return () => {
      document.title = 'Inspection Pal'
    }
  }, [title])
}
