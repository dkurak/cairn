-- Cairn 0015: more people. The admin can invite someone (sign-ups stay closed), a new person meets the coach
-- with an intro interview, and the shared library is split into sets so each person sees the ones they use.
--
-- profiles.onboarded_at  when the intro interview was saved (null = not yet: the app offers it, the coach runs it)
-- profiles.intro         what the interview learned: likes, dislikes, injuries, schedule, equipment, experience, watch
-- profiles.coach_note    a note from whoever invited them ("start her on the CC set"), a hint for the coach
-- profiles.library       which shared workout sets they use (null = every set)
-- workouts.collection    the set a shared workout belongs to (null = its category)

alter table public.profiles
  add column if not exists onboarded_at timestamptz,
  add column if not exists intro        jsonb not null default '{}'::jsonb,
  add column if not exists coach_note   text not null default '',
  add column if not exists library      text[];

alter table public.workouts
  add column if not exists collection text;

-- everyone already here has been using the app: no interview for them
update public.profiles set onboarded_at = coalesce(created_at, now()) where onboarded_at is null;
