-- Adds beds, baths, car spaces, and the listing description.
-- Safe to run more than once. Success with no rows is expected.

alter table public.listings add column if not exists bedrooms numeric(3, 1);
alter table public.listings add column if not exists bathrooms numeric(3, 1);
alter table public.listings add column if not exists carspaces numeric(3, 1);
alter table public.listings add column if not exists description text;

alter table public.listings drop constraint if exists listings_bedrooms_range;
alter table public.listings
  add constraint listings_bedrooms_range check (bedrooms is null or (bedrooms >= 0 and bedrooms <= 30));

alter table public.listings drop constraint if exists listings_bathrooms_range;
alter table public.listings
  add constraint listings_bathrooms_range check (bathrooms is null or (bathrooms >= 0 and bathrooms <= 30));

alter table public.listings drop constraint if exists listings_carspaces_range;
alter table public.listings
  add constraint listings_carspaces_range check (carspaces is null or (carspaces >= 0 and carspaces <= 30));

alter table public.listings drop constraint if exists listings_description_len;
alter table public.listings
  add constraint listings_description_len check (description is null or char_length(description) <= 8000);

create or replace view public.listing_cards
with (security_invoker = true) as
select
  l.id,
  l.group_id,
  l.url,
  l.title,
  l.address,
  l.rent_label,
  l.bedrooms,
  l.bathrooms,
  l.carspaces,
  l.description,
  l.created_by,
  l.created_at,
  (select count(*)::int from public.media m where m.listing_id = l.id and m.kind = 'photo') as photo_count,
  (select count(*)::int from public.media m where m.listing_id = l.id and m.kind = 'video') as video_count,
  (select count(*)::int from public.listing_notes n where n.listing_id = l.id) as note_count,
  (
    select m.storage_path
    from public.media m
    where m.listing_id = l.id and m.kind = 'photo'
    order by m.created_at asc
    limit 1
  ) as cover_path
from public.listings l;

notify pgrst, 'reload schema';
