-- Cairn 0017: fatigue, 0-10 like pain (0 fresh, 1-3 a bit tired, 4-6 tired, 7-10 wiped), one per day, stored with
-- the daily "overall feel" check-in. A day can have fatigue without a feel (and the other way round).
alter table public.daily_checkins
  add column if not exists fatigue smallint check (fatigue between 0 and 10),
  alter column feel drop not null;
