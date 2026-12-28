---
name: import-watch
description: Import Dave's Garmin watch activities into Cairn and match them to his log. Use when he asks to import, sync or reconcile watch files/workouts, or asks how to run the watch import.
---

# Import watch activities

Runs on Dave's own computer (it needs `.env.local` with the Supabase service key; a cloud session can't do it).

1. Make sure the watch files are in `data/garmin-watch/` (git-ignored, private). If the folder is empty, tell him:
   plug in the watch, open `GARMIN/Activity` (on a Mac, newer watches need OpenMTP or Android File Transfer),
   and copy everything into `data/garmin-watch/`. Copying all of it every time is fine.
2. Dry run: `npm run garmin:import`. It says how many it skips (already in Cairn), then lists what it found:
   - Pair with a session you logged that day - adds the watch's time / HR / calories
   - Not logged in Cairn - will be logged as new sessions (a Cairn workout followed on the watch keeps its name)
   - Gym sessions with nothing logged that day - kept as watch-only
3. Show him that list in a few lines and ask before saving.
4. On a yes: `npm run garmin:import -- --apply`. Then tell him to open Cairn and pull down to refresh; the plan catches
   up by itself (a logged workout ticks its plan day).

If a file can't be read, say how many and move on. Never commit anything from `data/garmin-watch/`.
