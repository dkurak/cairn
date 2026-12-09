-- Cairn 0018: when people were last here. One row per person per day they opened the app (nothing about what they did),
-- so the admin's People page can tell "quiet" from "here but not logging". Written by the app itself (AppProvider).
create table if not exists public.visits (
  user_id  uuid not null references auth.users(id) on delete cascade,
  day      date not null,                       -- their local day
  last_at  timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.visits enable row level security;
drop policy if exists visits_all on public.visits;
create policy visits_all on public.visits for all using (user_id = auth.uid()) with check (user_id = auth.uid());
