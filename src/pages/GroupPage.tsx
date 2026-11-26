import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { Banner } from '../components/Banner'
import { CommutePlaces } from '../components/CommutePlaces'
import { ListingForm } from '../components/ListingForm'
import { Shell } from '../components/Shell'
import { createListing, getGroup, listListings, listMembers } from '../lib/api'
import { errorText } from '../lib/errors'
import { countLabel, featureLabel, isUuid, listingTitle, personName } from '../lib/format'
import type { Group, Listing, ListingDraft, Member } from '../lib/types'
import { useTitle } from '../lib/useTitle'

export function GroupPage() {
  const { groupId = '' } = useParams()
  const navigate = useNavigate()
  const valid = isUuid(groupId)
  const [group, setGroup] = useState<Group | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [listings, setListings] = useState<Listing[]>([])
  const [loading, setLoading] = useState(valid)
  const [error, setError] = useState<string | null>(valid ? null : 'That group link is not valid.')
  const [showForm, setShowForm] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [formBusy, setFormBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  useTitle(group?.name ?? 'Group')

  const load = useCallback(async () => {
    if (!isUuid(groupId)) return
    setLoading(true)
    setError(null)
    try {
      const [nextGroup, nextMembers, nextListings] = await Promise.all([
        getGroup(groupId),
        listMembers(groupId),
        listListings(groupId),
      ])
      setGroup(nextGroup)
      setMembers(
        [...nextMembers].sort((a, b) => {
          if (a.role !== b.role) return a.role === 'owner' ? -1 : 1
          return personName(a.profile.display_name).localeCompare(personName(b.profile.display_name))
        }),
      )
      setListings(nextListings)
      setShowForm(nextListings.length === 0)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setLoading(false)
    }
  }, [groupId])

  useEffect(() => {
    void load()
  }, [load])

  const inviteLink = group ? `${window.location.origin}/join/${group.invite_code}` : ''

  async function onCreate(draft: ListingDraft) {
    if (!group) return
    setFormBusy(true)
    setFormError(null)
    try {
      const id = await createListing({ groupId: group.id, ...draft })
      navigate(`/g/${group.id}/l/${id}`)
    } catch (err) {
      setFormError(errorText(err))
      setFormBusy(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(inviteLink)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Shell back={{ to: '/', label: 'Your groups' }}>
      {loading ? <p className="status">Loading the group…</p> : null}
      <Banner>{error}</Banner>
      {group ? (
        <>
          <header className="page-head">
            <h1>{group.name}</h1>
            <p className="lede">{listings.length === 1 ? '1 listing' : `${listings.length} listings`}</p>
          </header>
          <section className="band">
            <div className="invite-line">
              <div>
                <p className="eyebrow">Invite your flatmates</p>
                <p className="code">{group.invite_code}</p>
              </div>
              <button className="btn ghost" type="button" onClick={() => void copyLink()}>
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            <p className="invite-link">{inviteLink}</p>
          </section>
          <ul className="member-list">
            {members.map((member) => {
              const name = personName(member.profile.display_name)
              return (
                <li key={member.profile.id}>
                  <Avatar name={name} url={member.profile.avatar_url} small />
                  <span>
                    {name}
                    {member.role === 'owner' ? ' · started the group' : ''}
                  </span>
                </li>
              )
            })}
          </ul>
          <CommutePlaces groupId={group.id} ownerId={group.created_by} />
          {showForm ? (
            <ListingForm
              bare
              submitLabel="Add listing"
              busy={formBusy}
              error={formError}
              showNote
              onSubmit={onCreate}
              onCancel={listings.length > 0 ? () => setShowForm(false) : undefined}
            />
          ) : (
            <div>
              <button className="btn primary" type="button" onClick={() => setShowForm(true)}>
                Add a listing
              </button>
            </div>
          )}
          <div className="rows">
            {listings.map((listing) => (
              <Link key={listing.id} className="listing-row" to={`/g/${group.id}/l/${listing.id}`}>
                <span className="thumb">
                  {listing.cover_url ? (
                    <img src={listing.cover_url} alt="" />
                  ) : (
                    <span className="cover-fallback">{listingTitle(listing).slice(0, 1)}</span>
                  )}
                </span>
                <span>
                  <h2>{listingTitle(listing)}</h2>
                  <p className="meta">
                    {[
                      listing.address && listing.address !== listingTitle(listing) ? listing.address : null,
                      featureLabel(listing),
                      listing.rent_label,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'No address yet'}
                  </p>
                  <p className="counts">{countLabel(listing.photo_count, listing.video_count, listing.note_count)}</p>
                </span>
              </Link>
            ))}
          </div>
        </>
      ) : null}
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
