-- Cairn 0018: the user's time zone (IANA, e.g. 'America/Denver'), set on the Profile page.
-- Null = use the device's own time zone. "Today", weeks and the coach's dates follow it.
alter table public.profiles
  add column if not exists time_zone text;
