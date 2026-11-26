import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { listCommutePlaces, saveListingPoint } from '../lib/api'
import { errorText } from '../lib/errors'
import { personName } from '../lib/format'
import type { CommutePlace, Listing } from '../lib/types'
import { avoidSummary, directionsUrl, fetchCommute, fetchGeocode, formatDistance, formatTransfers, type CommutePlan } from '../lib/travel'
import { ListingMap } from './ListingMap'

export function ListingPlace({
  listing,
  onPoint,
  children,
}: {
  listing: Listing
  onPoint: (latitude: number, longitude: number) => void
  children?: ReactNode
}) {
  const [places, setPlaces] = useState<CommutePlace[]>([])
  const [placesError, setPlacesError] = useState<string | null>(null)
  const [locateError, setLocateError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)

  useEffect(() => {
    let cancel = false
    void listCommutePlaces(listing.group_id)
      .then((next) => {
        if (!cancel) setPlaces(next)
      })
      .catch((err: unknown) => {
        if (!cancel) setPlacesError(errorText(err))
      })
    return () => {
      cancel = true
    }
  }, [listing.group_id])

  useEffect(() => {
    if (!listing.address || listing.latitude != null) return
    let cancel = false
    setLocating(true)
    setLocateError(null)
    void fetchGeocode(listing.address)
      .then(async (point) => {
        if (cancel) return
        await saveListingPoint(listing.id, point.latitude, point.longitude)
        if (!cancel) onPoint(point.latitude, point.longitude)
      })
      .catch((err: unknown) => {
        if (!cancel) setLocateError(errorText(err))
      })
      .finally(() => {
        if (!cancel) setLocating(false)
      })
    return () => {
      cancel = true
    }
  }, [listing.address, listing.id, listing.latitude, onPoint])

  const point =
    listing.latitude != null && listing.longitude != null
      ? { latitude: listing.latitude, longitude: listing.longitude }
      : null

  return (
    <div className="stack">
      {!listing.address ? <p className="meta">Add an address to put this listing on the map.</p> : null}
      {listing.address && !point && locating ? <p className="status">Finding the address…</p> : null}
      {locateError ? <p className="meta">{locateError}</p> : null}
      {listing.address && !point && !locating && !locateError ? (
        <p className="meta">This address could not be placed on the map. Edit it and include the suburb and postcode.</p>
      ) : null}
      {placesError ? <p className="meta">{placesError}</p> : null}
      {point && places.length === 0 && !placesError ? (
        <p className="meta">Add a work or uni address on the group page to see everyone's morning public transport trip.</p>
      ) : null}
      {point && places.length > 0 ? (
        <ul className="trip-list">
          {places.map((place) => (
            <Trip key={place.id} from={point} place={place} />
          ))}
        </ul>
      ) : null}
      {children}
      {point ? (
        <section className="card stack tight">
          <h2>Map</h2>
          <ListingMap latitude={point.latitude} longitude={point.longitude} />
        </section>
      ) : null}
    </div>
  )
}

function Trip({ from, place }: { from: { latitude: number; longitude: number }; place: CommutePlace }) {
  const [plan, setPlan] = useState<CommutePlan | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancel = false
    void fetchCommute(from, place, place.avoidModes)
      .then((next) => {
        if (!cancel) setPlan(next)
      })
      .catch((err: unknown) => {
        if (!cancel) setError(errorText(err))
      })
    return () => {
      cancel = true
    }
  }, [from.latitude, from.longitude, place.avoidModes, place.id, place.latitude, place.longitude])

  const who = personName(place.author?.display_name)
  const facts = plan
    ? [formatDistance(plan.distanceMeters), formatTransfers(plan.transfers), plan.summary].filter(Boolean).join(' · ')
    : ''

  return (
    <li>
      <p>
        <strong>
          {who} · {place.label}
        </strong>
      </p>
      {place.avoidModes.length > 0 ? <p className="meta">{avoidSummary(place.avoidModes)}</p> : null}
      {!plan && !error ? <p className="meta">Checking the morning public transport…</p> : null}
      {plan ? (
        <>
          <p>
            {plan.minutes} min{facts ? ` · ${facts}` : ''}
          </p>
          {plan.walkMinutes >= 8 ? <p className="meta">{plan.walkMinutes} min walk to the first stop</p> : null}
          <a href={directionsUrl(from, place)} target="_blank" rel="noreferrer">
            Directions
          </a>
        </>
      ) : null}
      {error ? <p className="meta">{error}</p> : null}
    </li>
  )
}
