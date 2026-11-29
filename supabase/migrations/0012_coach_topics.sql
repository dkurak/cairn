-- Cairn 0012: coach topics. Chats stay a stream of thought; topics organize the Q&A afterwards (a Q&A can sit in any topic,
-- whichever chat it came from). Messages with topic_id null are "not organized yet".

create table public.coach_topics (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null,
  summary     text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index coach_topics_user_idx on public.coach_topics(user_id, updated_at desc);
alter table public.coach_topics enable row level security;
create policy coach_topics_all on public.coach_topics for all using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.coach_messages add column topic_id uuid references public.coach_topics(id) on delete set null;
create index coach_messages_topic_idx on public.coach_messages(topic_id, created_at);
