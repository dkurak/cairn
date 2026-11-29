-- Cairn 0013: a real profile (birthday, height, weight, target, interests) with weight tracked over time,
-- and a signup that suits anyone, not just Dave: new people start with an empty home plan (the coach builds it),
-- in the build phase (not the hip calm-down), plus the shared travel set. The name typed at signup is used.

alter table public.profiles
  add column if not exists birth_date        date,
  add column if not exists height_in         numeric(4,1),
  add column if not exists target_weight_lb  numeric(5,1),
  add column if not exists interests         text not null default '';

create table if not exists public.weight_log (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  date        date not null,
  weight_lb   numeric(5,1) not null check (weight_lb > 0 and weight_lb < 1000),
  created_at  timestamptz not null default now(),
  unique (user_id, date)
);
create index if not exists weight_log_user_idx on public.weight_log(user_id, date desc);
alter table public.weight_log enable row level security;
drop policy if exists weight_log_all on public.weight_log;
create policy weight_log_all on public.weight_log for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- (Personal values - birthday, height, weight - are entered on the Profile page, never committed: this repo is public.)

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare home_id uuid; travel_id uuid;
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data->>'display_name'), ''), nullif(split_part(new.email, '@', 1), ''), 'Friend'));

  -- an empty home plan: the coach builds it with them
  insert into public.plans (owner_id, name, kind, items) values (new.id, 'My plan', 'home', '[]'::jsonb) returning id into home_id;
  -- the shared hotel-room set, handy on day one
  insert into public.plans (owner_id, name, kind, items)
    select new.id, name, kind, items from public.plans where owner_id is null and kind = 'travel';
  select id into travel_id from public.plans where owner_id = new.id and kind = 'travel' limit 1;

  insert into public.plan_state (user_id, phase, active_home_plan_id, active_travel_plan_id)
  values (new.id, 'build', home_id, travel_id);
  return new;
end $$;
