-- Cairn 0020: where you go and what you tap, so the screens can be trimmed to what gets used.
-- kind 'view' = time on a page (path normalised, ms on screen), 'tap' = a button or link (tile = its card's title).
create table if not exists public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  at timestamptz not null default now(),
  kind text not null check (kind in ('view', 'tap')),
  path text not null,
  tile text,
  target text,
  ms integer
);
create index if not exists usage_events_user_at on public.usage_events (user_id, at desc);
alter table public.usage_events enable row level security;
drop policy if exists usage_events_own on public.usage_events;
create policy usage_events_own on public.usage_events for all using (user_id = auth.uid()) with check (user_id = auth.uid());
