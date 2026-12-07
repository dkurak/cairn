-- Cairn 0016: a quick description for every workout, for reading on a phone without asking the coach.
-- description: { short: one line, about: 2-3 sentences, exercises: { "<exercise>": "<how-to cue>" } }
-- Written by /api/describe (Claude) the first time a workout is shown, and again whenever its version moves on
-- (description_version = the version it describes). Changing the description doesn't bump the workout's version.
alter table public.workouts
  add column if not exists description         jsonb,
  add column if not exists description_version int;
