import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { addCommutePlace, deleteCommutePlace, listCommutePlaces, loadTravelPreferences, saveTravelPreferences } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { errorText } from '../lib/errors'
import { personName } from '../lib/format'
import type { CommutePlace } from '../lib/types'
import { avoidSummary, TRAVEL_MODES, type TravelMode } from '../lib/travel'

export function CommutePlaces({ groupId, ownerId }: { groupId: string; ownerId: string | null }) {
  const { user } = useAuth()
  const [places, setPlaces] = useState<CommutePlace[]>([])
  const [label, setLabel] = useState('')
  const [address, setAddress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [avoid, setAvoid] = useState<TravelMode[]>([])
  const [prefError, setPrefError] = useState<string | null>(null)
  const [savingPref, setSavingPref] = useState(false)

  useEffect(() => {
    let cancel = false
    void listCommutePlaces(groupId)
      .then((next) => {
        if (!cancel) setPlaces(next)
      })
      .catch((err: unknown) => {
        if (!cancel) setError(errorText(err))
      })
    return () => {
      cancel = true
    }
  }, [groupId])

  useEffect(() => {
    let cancel = false
    void loadTravelPreferences()
      .then((modes) => {
        if (!cancel) setAvoid(modes)
      })
      .catch((err: unknown) => {
        if (!cancel) setPrefError(errorText(err))
      })
    return () => {
      cancel = true
    }
  }, [])

  async function toggleAvoid(mode: TravelMode) {
    const next = avoid.includes(mode) ? avoid.filter((item) => item !== mode) : [...avoid, mode]
    if (next.length === TRAVEL_MODES.length) {
      setPrefError('Leave one way to travel so a trip can still be planned.')
      return
    }
    const previous = avoid
    setAvoid(next)
    setPrefError(null)
    setSavingPref(true)
    try {
      const saved = await saveTravelPreferences(next)
      setAvoid(saved)
      setPlaces((current) =>
        current.map((place) => (place.created_by === user?.id ? { ...place, avoidModes: saved } : place)),
      )
    } catch (err) {
      setAvoid(previous)
      setPrefError(errorText(err))
    } finally {
      setSavingPref(false)
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (places.length >= 8) {
      setError('Eight places is enough to compare. Remove one before adding another.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const place = await addCommutePlace({ groupId, label, address })
      setPlaces((current) => [...current, place])
      setLabel('')
      setAddress('')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  async function onDelete(place: CommutePlace) {
    setError(null)
    try {
      await deleteCommutePlace(place.id)
      setPlaces((current) => current.filter((item) => item.id !== place.id))
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <section className="band">
      <div>
        <h2>Commute places</h2>
        <p className="meta">Work, uni, or anywhere a flatmate needs to reach. Each listing shows the morning public transport trip.</p>
      </div>
      <div className="band">
        <p className="meta">Avoid</p>
        <div className="chips" role="group" aria-label="Travel to avoid">
          {TRAVEL_MODES.map((mode) => (
            <button
              key={mode.id}
              className={avoid.includes(mode.id) ? 'chip active' : 'chip'}
              type="button"
              aria-pressed={avoid.includes(mode.id)}
              disabled={savingPref}
              onClick={() => void toggleAvoid(mode.id)}
            >
              {mode.label}
            </button>
          ))}
        </div>
        {prefError ? <p className="meta">{prefError}</p> : null}
      </div>
      {error ? <p className="meta">{error}</p> : null}
      {places.length > 0 ? (
        <ul className="trip-list">
          {places.map((place) => {
            const canDelete = user?.id === place.created_by || user?.id === ownerId
            return (
              <li key={place.id}>
                <p>
                  <strong>
                    {personName(place.author?.display_name)} · {place.label}
                  </strong>
                </p>
                <p className="meta">{place.address}</p>
                {place.avoidModes.length > 0 ? <p className="meta">{avoidSummary(place.avoidModes)}</p> : null}
                {canDelete ? (
                  <button className="btn ghost" type="button" onClick={() => void onDelete(place)}>
                    Remove
                  </button>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
      <form className="stack tight" onSubmit={(event) => void onSubmit(event)}>
        <div className="split">
          <label className="field">
            <span>Name</span>
            <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Work" maxLength={40} required />
          </label>
          <label className="field">
            <span>Address</span>
            <input
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="1 Martin Place, Sydney NSW 2000"
              maxLength={180}
              required
            />
          </label>
        </div>
        <div>
          <button className="btn ghost" type="submit" disabled={busy}>
            {busy ? 'Finding the address…' : 'Add place'}
          </button>
        </div>
      </form>
    </section>
  )
}
