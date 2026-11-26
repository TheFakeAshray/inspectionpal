-- Travel preferences on each person, such as avoiding the bus.
-- Paste this into the Supabase SQL editor and run it once.
-- "Success. No rows returned" is the expected result.

alter table public.profiles add column if not exists avoid_modes text[] not null default '{}';
alter table public.profiles drop constraint if exists profiles_avoid_modes;
alter table public.profiles
  add constraint profiles_avoid_modes
  check (avoid_modes <@ array['bus', 'train', 'metro', 'light_rail', 'ferry']::text[]);

notify pgrst, 'reload schema';
