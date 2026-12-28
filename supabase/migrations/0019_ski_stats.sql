-- Cairn 0019: resort ski stats from the watch. descent_m was already kept; add the number of runs and top speed (m/s).
-- Re-running npm run garmin:import fills them for activities imported before.
alter table public.activities
  add column if not exists runs int,
  add column if not exists max_speed real;
