import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export function ListingMap({ latitude, longitude }: { latitude: number; longitude: number }) {
  const node = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = node.current
    if (!element) return
    const map = L.map(element, { scrollWheelZoom: false, zoomControl: true }).setView([latitude, longitude], 16)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)
    L.marker([latitude, longitude], {
      icon: L.divIcon({ className: 'map-pin', iconSize: [16, 16], iconAnchor: [8, 8] }),
      keyboard: false,
    }).addTo(map)
    const frame = window.requestAnimationFrame(() => map.invalidateSize())
    return () => {
      window.cancelAnimationFrame(frame)
      map.remove()
    }
  }, [latitude, longitude])

  return <div className="listing-map" ref={node} />
}
