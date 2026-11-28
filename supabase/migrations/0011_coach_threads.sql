-- Cairn 0011: separate coach chats (threads). "New chat" starts a fresh one; old ones can be reopened.

create table public.coach_threads (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null default 'New chat',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index coach_threads_user_idx on public.coach_threads(user_id, updated_at desc);
alter table public.coach_threads enable row level security;
create policy coach_threads_all on public.coach_threads for all using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.coach_messages add column thread_id uuid references public.coach_threads(id) on delete cascade;
create index coach_messages_thread_idx on public.coach_messages(thread_id, created_at);

-- everything said so far becomes one thread per person
with u as (
  select user_id, min(created_at) as first_at, max(created_at) as last_at from public.coach_messages group by user_id
), t as (
  insert into public.coach_threads (user_id, title, created_at, updated_at)
  select user_id, 'Earlier chats', first_at, last_at from u returning id, user_id
)
update public.coach_messages m set thread_id = t.id from t where m.user_id = t.user_id and m.thread_id is null;
