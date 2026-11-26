-- Map pin on each listing, and the places a flatmate commutes to.
-- Safe to run more than once. Success with no rows is expected.

alter table public.listings add column if not exists latitude double precision;
alter table public.listings add column if not exists longitude double precision;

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

create index if not exists commute_group_idx on public.commute_places (group_id, created_at);

alter table public.commute_places enable row level security;

revoke all on table public.commute_places from anon, public;
grant select, insert, delete on public.commute_places to authenticated;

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

notify pgrst, 'reload schema';
