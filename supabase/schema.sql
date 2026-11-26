-- Inspection Pal
-- Project: https://glcvaxahirupqctzjddq.supabase.co
--
-- Paste this whole file into the Supabase SQL editor and run it once.
-- Safe to run again: tables are kept, policies are replaced.
--
-- After it succeeds, Storage should show a private bucket named "media".

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  constraint profiles_name_len check (display_name is null or char_length(display_name) <= 80)
);

alter table public.profiles add column if not exists avoid_modes text[] not null default '{}';
alter table public.profiles drop constraint if exists profiles_avoid_modes;
alter table public.profiles
  add constraint profiles_avoid_modes
  check (avoid_modes <@ array['bus', 'train', 'metro', 'light_rail', 'ferry']::text[]);

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint groups_name_len check (char_length(btrim(name)) between 2 and 80),
  constraint groups_invite_code_format check (invite_code ~ '^[A-Z0-9]{6}$'),
  constraint groups_invite_code_key unique (invite_code)
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id),
  constraint members_role check (role in ('owner', 'member'))
);

create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  url text not null,
  title text,
  address text,
  rent_label text,
  bedrooms numeric(3, 1),
  bathrooms numeric(3, 1),
  carspaces numeric(3, 1),
  description text,
  latitude double precision,
  longitude double precision,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint listings_url_http check (url ~* '^https?://'),
  constraint listings_url_len check (char_length(url) between 8 and 2000),
  constraint listings_title_len check (title is null or char_length(title) <= 140),
  constraint listings_address_len check (address is null or char_length(address) <= 180),
  constraint listings_rent_len check (rent_label is null or char_length(rent_label) <= 40),
  constraint listings_bedrooms_range check (bedrooms is null or (bedrooms >= 0 and bedrooms <= 30)),
  constraint listings_bathrooms_range check (bathrooms is null or (bathrooms >= 0 and bathrooms <= 30)),
  constraint listings_carspaces_range check (carspaces is null or (carspaces >= 0 and carspaces <= 30)),
  constraint listings_description_len check (description is null or char_length(description) <= 8000)
);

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

alter table public.listings add column if not exists latitude double precision;
alter table public.listings add column if not exists longitude double precision;

create table if not exists public.media (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  storage_path text not null unique,
  kind text not null,
  area text not null default 'other',
  caption text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint media_kind check (kind in ('photo', 'video')),
  constraint media_area check (area in ('exterior', 'entry', 'living', 'kitchen', 'bedroom', 'bathroom', 'laundry', 'outdoor', 'other')),
  constraint media_caption_len check (caption is null or char_length(caption) <= 280)
);

create table if not exists public.listing_notes (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null,
  created_at timestamptz not null default now(),
  constraint notes_body_len check (char_length(body) between 1 and 4000)
);

create index if not exists members_user_idx on public.group_members (user_id);
create index if not exists listings_group_created_idx on public.listings (group_id, created_at desc);
create index if not exists media_listing_idx on public.media (listing_id, created_at);
create table if not exists public.commute_places (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  label text not null,
  address text not null,
  latitude double precision not null,
  longitude double precision not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint commute_label_len check (char_length(label) between 1 and 40),
  constraint commute_address_len check (char_length(address) between 3 and 180),
  constraint commute_coords check (latitude between -45 and -8 and longitude between 110 and 160)
);

create index if not exists notes_listing_idx on public.listing_notes (listing_id, created_at);
create index if not exists commute_group_idx on public.commute_places (group_id, created_at);

-- Security definer so membership checks do not recurse through row level security.
create or replace function public.is_group_member(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members
    where group_id = gid
      and user_id = auth.uid()
  );
$$;

create or replace function public.create_group(group_name text, invite text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  gid uuid;
  clean_name text := btrim(group_name);
  clean_code text := upper(btrim(invite));
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if char_length(clean_name) < 2 or char_length(clean_name) > 80 then
    raise exception 'Group name must be between 2 and 80 characters';
  end if;
  if clean_code !~ '^[A-Z0-9]{6}$' then
    raise exception 'Invite code must be 6 letters or numbers';
  end if;

  insert into public.groups (name, invite_code, created_by)
  values (clean_name, clean_code, auth.uid())
  returning id into gid;

  insert into public.group_members (group_id, user_id, role)
  values (gid, auth.uid(), 'owner');

  return gid;
end;
$$;

create or replace function public.join_group(invite text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  gid uuid;
  clean_code text := upper(btrim(invite));
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;

  select id into gid
  from public.groups
  where invite_code = clean_code;

  if gid is null then
    raise exception 'No group found for that code';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (gid, auth.uid(), 'member')
  on conflict (group_id, user_id) do nothing;

  return gid;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(coalesce(new.email, 'flatmate'), '@', 1)
    ),
    coalesce(
      new.raw_user_meta_data ->> 'avatar_url',
      new.raw_user_meta_data ->> 'picture'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.protect_media_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id is distinct from old.id
     or new.listing_id is distinct from old.listing_id
     or new.group_id is distinct from old.group_id
     or new.storage_path is distinct from old.storage_path
     or new.kind is distinct from old.kind
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
  then
    raise exception 'Only the room and caption can be changed';
  end if;
  return new;
end;
$$;

drop trigger if exists media_protect_columns on public.media;
create trigger media_protect_columns
  before update on public.media
  for each row execute function public.protect_media_columns();

create or replace function public.protect_listing_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id is distinct from old.id
     or new.group_id is distinct from old.group_id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
  then
    raise exception 'Those listing fields are fixed';
  end if;
  return new;
end;
$$;

drop trigger if exists listings_protect_columns on public.listings;
create trigger listings_protect_columns
  before update on public.listings
  for each row execute function public.protect_listing_columns();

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

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.listings enable row level security;
alter table public.media enable row level security;
alter table public.listing_notes enable row level security;
alter table public.commute_places enable row level security;

alter table public.media replica identity full;
alter table public.listing_notes replica identity full;
alter table public.listings replica identity full;

revoke all on table public.profiles from anon, public;
revoke all on table public.groups from anon, public;
revoke all on table public.group_members from anon, public;
revoke all on table public.listings from anon, public;
revoke all on table public.media from anon, public;
revoke all on table public.listing_notes from anon, public;
revoke all on table public.commute_places from anon, public;
revoke all on table public.listing_cards from anon, public;

grant select, insert, update on public.profiles to authenticated;
grant select, update on public.groups to authenticated;
grant select on public.group_members to authenticated;
grant select, insert, update, delete on public.listings to authenticated;
grant select, insert, update, delete on public.media to authenticated;
grant select, insert, delete on public.listing_notes to authenticated;
grant select, insert, delete on public.commute_places to authenticated;
grant select on public.listing_cards to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.protect_media_columns() from public, anon, authenticated;
revoke all on function public.protect_listing_columns() from public, anon, authenticated;
revoke all on function public.is_group_member(uuid) from public, anon;
revoke all on function public.create_group(text, text) from public, anon;
revoke all on function public.join_group(text) from public, anon;

grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.create_group(text, text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
-- Trigger functions still need to run as the signed-in user.
grant execute on function public.protect_media_columns() to authenticated;
grant execute on function public.protect_listing_columns() to authenticated;

drop policy if exists "profiles select" on public.profiles;
create policy "profiles select"
on public.profiles for select
to authenticated
using (
  id = (select auth.uid())
  or exists (
    select 1
    from public.group_members mine
    join public.group_members theirs on theirs.group_id = mine.group_id
    where mine.user_id = (select auth.uid())
      and theirs.user_id = profiles.id
  )
);

drop policy if exists "profiles insert" on public.profiles;
create policy "profiles insert"
on public.profiles for insert
to authenticated
with check (id = (select auth.uid()));

drop policy if exists "profiles update" on public.profiles;
create policy "profiles update"
on public.profiles for update
to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

drop policy if exists "groups select" on public.groups;
create policy "groups select"
on public.groups for select
to authenticated
using (public.is_group_member(id));

drop policy if exists "groups update" on public.groups;
create policy "groups update"
on public.groups for update
to authenticated
using (created_by = (select auth.uid()))
with check (created_by = (select auth.uid()));

drop policy if exists "members select" on public.group_members;
create policy "members select"
on public.group_members for select
to authenticated
using (public.is_group_member(group_id));

drop policy if exists "listings select" on public.listings;
create policy "listings select"
on public.listings for select
to authenticated
using (public.is_group_member(group_id));

drop policy if exists "listings insert" on public.listings;
create policy "listings insert"
on public.listings for insert
to authenticated
with check (
  public.is_group_member(group_id)
  and created_by = (select auth.uid())
);

drop policy if exists "listings update" on public.listings;
create policy "listings update"
on public.listings for update
to authenticated
using (public.is_group_member(group_id))
with check (public.is_group_member(group_id));

drop policy if exists "listings delete" on public.listings;
create policy "listings delete"
on public.listings for delete
to authenticated
using (
  public.is_group_member(group_id)
  and (
    created_by = (select auth.uid())
    or exists (
      select 1
      from public.groups g
      where g.id = listings.group_id
        and g.created_by = (select auth.uid())
    )
  )
);

drop policy if exists "media select" on public.media;
create policy "media select"
on public.media for select
to authenticated
using (public.is_group_member(group_id));

drop policy if exists "media insert" on public.media;
create policy "media insert"
on public.media for insert
to authenticated
with check (
  public.is_group_member(group_id)
  and created_by = (select auth.uid())
  and exists (
    select 1
    from public.listings l
    where l.id = listing_id
      and l.group_id = group_id
  )
);

drop policy if exists "media update" on public.media;
create policy "media update"
on public.media for update
to authenticated
using (public.is_group_member(group_id))
with check (public.is_group_member(group_id));

drop policy if exists "media delete" on public.media;
create policy "media delete"
on public.media for delete
to authenticated
using (
  public.is_group_member(group_id)
  and created_by = (select auth.uid())
);

drop policy if exists "commute select" on public.commute_places;
create policy "commute select"
on public.commute_places for select
to authenticated
using (public.is_group_member(group_id));

drop policy if exists "commute insert" on public.commute_places;
create policy "commute insert"
on public.commute_places for insert
to authenticated
with check (
  created_by = auth.uid()
  and public.is_group_member(group_id)
);

drop policy if exists "commute delete" on public.commute_places;
create policy "commute delete"
on public.commute_places for delete
to authenticated
using (
  public.is_group_member(group_id)
  and (
    created_by = auth.uid()
    or exists (
      select 1
      from public.groups g
      where g.id = commute_places.group_id
        and g.created_by = auth.uid()
    )
  )
);

drop policy if exists "notes select" on public.listing_notes;
create policy "notes select"
on public.listing_notes for select
to authenticated
using (
  exists (
    select 1
    from public.listings l
    where l.id = listing_id
      and public.is_group_member(l.group_id)
  )
);

drop policy if exists "notes insert" on public.listing_notes;
create policy "notes insert"
on public.listing_notes for insert
to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1
    from public.listings l
    where l.id = listing_id
      and public.is_group_member(l.group_id)
  )
);

drop policy if exists "notes delete" on public.listing_notes;
create policy "notes delete"
on public.listing_notes for delete
to authenticated
using (author_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media',
  'media',
  false,
  104857600,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/heic',
    'image/heif',
    'video/mp4',
    'video/quicktime',
    'video/webm'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "media objects read" on storage.objects;
create policy "media objects read"
on storage.objects for select
to authenticated
using (
  bucket_id = 'media'
  and public.is_group_member(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "media objects insert" on storage.objects;
create policy "media objects insert"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'media'
  and public.is_group_member(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "media objects delete" on storage.objects;
create policy "media objects delete"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'media'
  and public.is_group_member(((storage.foldername(name))[1])::uuid)
  and (
    owner = (select auth.uid())
    or owner_id = (select auth.uid())::text
  )
);

do $$
begin
  alter publication supabase_realtime add table public.listings;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.media;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.listing_notes;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
