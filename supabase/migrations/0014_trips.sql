-- Cairn 0014: trips. Plan them ahead (where, when, what you'll have, jogging) so the coach can bend the program around them
-- and the app can offer travel mode on the day. Travel mode itself (plan_state.travel) is unchanged.

create table public.trips (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  place       text not null default '',
  start_date  date not null,
  end_date    date not null,
  gear        text not null default 'bodyweight' check (gear in ('gym','bodyweight')),
  jog         boolean not null default false,
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  check (end_date >= start_date)
);
create index trips_user_idx on public.trips(user_id, start_date);
alter table public.trips enable row level security;
create policy trips_all on public.trips for all using (user_id = auth.uid()) with check (user_id = auth.uid());
