-- Cairn 0023: a home plan written ahead (on a Sunday, for next week) starts on its Monday.
-- Sessions before starts_on never count toward it, so next week's plan doesn't open mostly done.
alter table public.plans add column if not exists starts_on date;
