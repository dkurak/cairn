# Cairn - site map and components

> **Keep this current.** Any change to a route, a tile on a screen, a shared component, the nav, a coach tool,
> an API route or a database migration updates this file in the same change. Add a line to the
> [Changelog](#9-changelog) at the bottom. (The rule is also in `CLAUDE.md`, so cloud sessions follow it too.)

As of 2026-12-28, migrations 0001-0023. (0023 `plans.starts_on`: a home plan written on a Sunday for next week starts on its Monday; without it the plan saves without it and last week's days can tick it.) (0022 swaps ATX Rings Run's knee drive for a standing march.) (0021 inserts the shared ATX Rings Run and ATX Hill Run workouts, category ATX.) (0020 `usage_events`: page views and taps for "How you use Cairn"; without it the tracker stops quietly and the card says so.) (0019 `activities.runs` + `max_speed`: resort ski runs and top speed; without it the app loads no watch activities until it is applied.) (0018 `profiles.time_zone`: without it the Profile time zone doesn't save and says so; days follow the device.) (0017 fatigue: without it the fatigue rows don't save and say so.) (0016 workout descriptions: without it workouts just show no description.) (0015 people and sets: invite, intro interview, workout sets; without it those hide and everyone counts as having done the intro.) (0011 `coach_threads`: without it the coach is one long chat, as before.) (0008 `program_weeks` and 0009 draft weeks + week versions must be applied in Supabase for planning ahead; without them the app falls back to the old behavior and the program pages say so.)

---

## 1. Site map

```mermaid
flowchart TD
  guest["Guests: /welcome (landing at /), /browse, /find"] --> login
  login["/login<br/>sign in / create account (password, Google/Apple when on), email link, reset"] --> shell
  cb["/auth/callback"] -.-> shell

  subgraph shell["App shell (every screen)"]
    top["Top bar: logo (menu), page title, Ask coach, Home / Traveling chip, avatar"]
    nav["Phone: 6 bottom tabs<br/>Laptop: slide-out menu"]
    coach["Coach pane (right, global)"]
    sheets["Sheets: Log, Travel"]
  end

  shell --> today["Today /"]
  shell --> day["Any day /day/[date]"]
  shell --> plan["Plan /plan"]
  shell --> body["Body /body"]
  shell --> history["History /history"]
  history --> review["Year in review /history/review/[year]"]
  shell --> library["Library /library"]
  top --> account["Account /account"]
  account --> peoplepg["People /people (admin)"]

  library --> workout["Workout /library/[id]"]
  plan --> program["Program /plan/program/[id]"]
  program --> pweek["Program week /plan/program/[id]/week/[n]"]
  pweek --> workout

  today -. same layout .- day
  coach --> chat["/api/chat"]
  library --> garmin["/api/garmin (.fit / zip)"]
  today --> recap["/api/recap"]
  account --> people["/api/people (admin)"]
  peoplepg --> people
  library --> describe["/api/describe"]
```

## 2. Frame and navigation

| Piece | Where | Notes |
|---|---|---|
| Top bar | `Shell.tsx` | menu button (laptop only), "Cairn", At home / Traveling switch, avatar to `/account` |
| Bottom tabs (phone) | `Shell.tsx` | Today, Coach (opens the pane), Plan, Body, History, Library |
| Slide-out menu (laptop) | `Shell.tsx` | Today, Plan, Body, History, Library, and People for the admin (no Coach: "Ask coach" is in the top bar); pushes the page right, stays open while navigating, remembered in `localStorage` (`cairn.menu`) |
| Usage tracker | `Usage.tsx` `useUsageTracking` (in `Shell`) | one `view` per screen with time on screen (paths normalised by `pageOf` in `lib/usage.ts`), one `tap` per button/link with its card's title (`tileOf`: card h2, Coach, sheet, Menu, Top bar). Queued in `localStorage` (`cairn.usageQ`), saved to `usage_events` every 20s and when the app is hidden. Own rows only. A control can set `data-track` for a better label |
| Pull to refresh | `PullToRefresh.tsx` (in `Shell`) | home-screen app only (Safari has its own): pull down from the top, spinner, release to reload the page (new data + new version); ignored in the coach pane, sheets, the day strip and inputs |
| Coach pane | `CoachDrawer.tsx` + `Chat.tsx` | right side, pushes the page left; stays mounted so the chat keeps its state; Esc closes |
| Log sheet | `LogSheet.tsx` (opened by `openLog`) | workout(s), date, vert, pain, feel, notes; also used for rest days and back-dated entries |
| Travel sheet | `TravelSheet.tsx` (opened by `openTravel`) | gear (gym / bodyweight), jogging, return date; sends the answers to the coach |
| Quick intro sheet | `IntroSheet.tsx` (opened by `openIntro("start" \| "refresh")`, rules in `lib/quickIntro.ts`) | tap answers: goal (up to 2), days, minutes, where, fitness now, what you enjoy, pain now (+ where), Garmin, anything else. Saves to `profiles.intro` (merged with what they told the coach in chat; the answers kept in `intro.quick`) and sends one "My quick start:" / "My refresh:" message; the coach builds the starter week (or the refresh) with no more questions. "Start" skips questions already answered in chat |
| Intro / refresh banner | `IntroNudge.tsx` | Today, Plan, Coach topics: "Welcome back - let's finish your intro" (started, not done), "Meet your coach" (not started; Today shows its own card when there's no plan), "Time for a refresh?" (plan, goals and program unchanged for 4+ weeks; "Not now" snoozes 14 days on that device) |
| App state | `AppProvider.tsx` (`useApp()`) | `data`, `sb`, `uid`, `today`, `status`, `run`, `openLog`, `openTravel`, `saveProposal`, `askCoach`, `coachOpen`, `outbox` |

Auth: `src/proxy.ts` lets signed-out visitors see `/welcome` (it is `/` for guests), `/browse`, `/find`, `/login` and `/auth`, and sends everything else to `/login?next=...` (signed-in people never see `/welcome`; `/browse` goes to the Library); `(app)/layout.tsx` loads everything once (`loadAll`) and hands it to `AppProvider`.

## 3. Screens and their tiles

### Today `/` and any day `/day/[date]` (one component: `DayView.tsx`)
Same layout for past, today and future; only the contents change. Future days grey out the check-in.

| Tile | Component | Shown |
|---|---|---|
| Header: ‹ day ›, Back to today, Ask coach | `DayView` | always |
| Day strip (7 tiles centred on the selected day; rest = dashed grey, tour = accent, selected = filled; a day with several sessions lists them all, "✓ Resort+EZ4") | `DayView` | always |
| Up next (calm-down / plan item / no plan / week done) | `DayView` | today |
| Done card (what was logged, rundown) | `DayView` | past days |
| Planned card (disabled Done / Skip, rundown) | `DayView` | future days |
| Trips card (`Trips.tsx`: upcoming/past trips, add/edit/delete, "Plan around it") | `Trips` | plan, under Programs |
| Trip-started banner (offers travel mode, never switches by itself) | `TripBanner` in `Trips.tsx` | today, above the program banner |
| Program week banner ("Use the draft" / "Adjust it first" / "Build this week") | `ProgramWeekBanner` in `Programs.tsx` | today (full width, right under the day strip) |
| Plan-ahead / re-plan suggestion (reasons, button to the coach, "Not now") | `ProgramNudge.tsx` | today |
| "You're set" tile: weeks mapped out (dots) + a peek at the next week | `ProgramAhead.tsx` | today, when a plan is in place and no suggestion is showing |
| Tour green light | `DayView` + `rules.greenLight` | today, only when a tour is close |
| After-tour check-in banner | `DayView` | morning after a tour |
| Quick check-in (overall feel, fatigue 0-10, one tap per pain area, exact 0-10, add area) | `QuickCheck.tsx` | all days (disabled in the future) |
| AI recap with next steps | `Recap.tsx` -> `/api/recap` | today |
| Meet your coach / Finish your intro (Quick start, Chat instead) - in place of "No plan yet" | `DayView` | today, someone new with no plan until the intro is done (`needsIntro`) |
| Intro / refresh banner | `IntroNudge` | today; see Shared components |
| Log something else: four icon tiles - Tour, Resort, Workout, Rest (`LogShortcuts`, icons from `ActivityIcon`) inside the Up next / Done card | `DayView` | today |
| Logged / Logged today (that day's entries; tap to edit or delete) | `RecentList.tsx` | any day with entries (today: above the Recap) |

### Plan `/plan`
What you're working toward, this week, and the two switches. Everything you've done lives in History.

| Tile | Component | Notes |
|---|---|---|
| Intro / refresh banner | `IntroNudge` | unfinished intro, or nothing changed in 4+ weeks. Goals card also has "Quick start" / "Redo my intro" |
| Program week banner | `ProgramWeekBanner` | only when the active program has moved to a week with no plan (or a drafted one) |
| Plan-ahead / re-plan suggestion | `ProgramNudge` | only when the app thinks it helps (see Program planning rules) |
| "You're set" tile | `ProgramAhead` | instead of the suggestion, when weeks ahead are planned |
| Programs (active program, phase bar, Check in / Pause / This week, saved bank) | `Programs.tsx`, `PhaseBar.tsx` | the title and each phase link into the program and its weeks |
| This week / Travel set (checklist, tap a number to mark done; aside shows the program week the plan was written for and N of M done) + link to History | `plan/page.tsx` | left column |
| Next-tour banner | `plan/page.tsx` | right column, only when relevant |
| Goals | `plan/page.tsx` | text the coach keeps (`profiles.goals`) |
| **Right now**: where you're training (home or trip details, edit, start over) and the rehab mode for the primary pain area ("Flared? Back to calm-down" / "Start the plan") | `RightNow.tsx` | the rehab row only shows for someone with a primary pain area (or in calm-down) |

### Program `/plan/program/[id]` and week `/plan/program/[id]/week/[n]`
One layout (`program/[id]/layout.tsx`) so the top never changes while you move around; only the week below swaps.
1. **Program** card: status, how it's going (with reasons), progress, goal, actions (Build this week / Use the draft / Check in, Adjust this week, Plan ahead, Re-plan the rest, Change program, Pause, ...) and a "Program details" fold (type, dates, equipment, notes, "done when" checks).
2. **Where you stand** (`ProgramDashboard`, rules in `lib/programDash.ts`): traffic-light gauges - Consistency (planned sessions done), the main area's pain (flaring / calm days), Planned ahead, Goal day countdown (milestones: done-when checks) - plus the overall health tag and reasons.
3. **The plan** (`ProgramDashboard`): one tile per phase (Now / Next / Done, sessions done) with its goal, "Coming out" and its weeks as a Monday-Sunday grid: each day shows an icon (`ActivityIcon`: skier up = tour, skier down = resort, couch = rest, dumbbell = library workout; `iconFor` in `lib/programDash.ts`) over the short workout name, green check = done, red = missed, gold edge = tour, dashed = rest, "★ Goal" on the event day; tap a day for that day, a week label for that week. Replaced the old phase pills (`PhaseExplorer`, deleted).
4. **Week** (`WeekView`, the landing is the current week): heading with prev/next; "This week" (status, stats, the redraft / adjust buttons - the coach does the rebuilding), Logged this week, Versions; and **The plan**: one short row per day, tap a day to open its workout tiles. A drafted week shows a Draft tag and the coach's "Why".
The "You're set" tile on Today and Plan is the way in: its title, each week dot and "See the whole plan" link here.

### Body `/body` (range: Week, Month default, Quarter, Year, Max - `BODY_RANGES` in `lib/stats.ts`)
Trends first, day-by-day rows last.
1. **Pain check** (`PainCard.tsx`: per area 0-10, trend line for the range placed by date, "mostly better" to stop tracking) and **Fatigue** (`FatigueCard.tsx`: today 0-10, trend line for the range, "Move to fatigue" for a pain area named like fatigue/tired/energy). Both use `PainLine` with `from`/`to`.
2. **How you've felt** (`FeelHeatmap`, same calendar grid as History's activity calendar; Rough red / OK amber / Good light green / Great green; the day's check-in, else the latest session feel; counts in the aside) and **When pain rises** (`PainRises.tsx`, `painRises` in `lib/bodyTrends.ts`): per tracked area, a rise = the daily check up 2+ vs the check before (within 4 days) or into 4+; a climb counts once, to its peak. Tiles (`StatTile`): rises, avg days from the peak to ease 1 and 2 notches; "Before a rise": activity types in the 2 days before + the day vs the share of ordinary checked days, biggest tour, fatigue before rises vs average; a table of the last 8 rises.
3. Recent notes (in range) and Resolved areas (track again).
4. **Daily numbers**: one row per day in range (each area's pain, fatigue with clear ✕, felt), last 7 with "Show all N days".

### History `/history` (range: 4 weeks default, Quarter, Year, Max; starts at the first tracked day)
At the top, a **year in review** card links to `/history/review/[year]` (see below).
Built around **versatility** (how varied your training is), with weekly bars on 4 weeks / Quarter and monthly bars on Year / Max.
1. **Top strip**, follows the range, current slot at the right: 4 weeks = **Last 7 days** (a coloured square per session, tap a day to open it); Quarter = **Last 13 weeks** (one column per Monday week, month name where a month starts); Year and Max = **Last 12 months** (one column per month). Week and month columns are shaded light to dark by the share of their days with a workout (the number in the column; one per day counts), with a small key below.
2. **KPIs** (`StatTile`): sessions (vs the period before), active days (with "N weeks in a row" from the weekly streak), **Variety** (how many types, and the biggest one's share), green-zone %.
2b. **Visual KPI row** (`KpiVisuals.tsx`, a trial row for Dave to pick from): active vs rest days ring, sessions a week out of 7 (seven cells), variety split bar (group colours) and pain-during split bar (0 / 1-3 / 4-6 / 7-10).
3. **Sessions per week / month, stacked by activity type** (`StackedBars` + `TypeLegend`, with a table view) and a one-line read ("7 types; Gym is 57%; not done in 4 weeks: Run, Hike...").
4. **By activity**: one row per type with count, share, "last done", tour vert and miles, in family order with a darker line between families; the Other row lists what's in it (e.g. "Cardio 8, Tennis 4").
5. **Ski stats** (`ActivityStats.tsx`, numbers from `activityTotals` + `TILE_SETS` in `lib/stats.ts`): a card each for Backcountry ski (tours, vert up + avg, biggest day, distance, time, vert down, top speed) and Resort ski (days, vert down + avg, runs + avg/most, biggest day, distance, time, top speed), for the range; only types with sessions show. Watch numbers come from the linked `activities` row; "-" where no watch file has it. To give another type a card, add a tile set to `TILE_SETS` and its key to the `groups` prop.
5b. **Trends** (`TrendTiles` in `Trends.tsx`): small multiples per week / month for Sessions, Time (linked watch activity seconds, else "N min" in notes; says how many sessions have a time), Tour vert and Miles - total, avg per bucket, mini bars (current bucket highlighted, dashed = average) and "lately vs earlier" (2nd half vs 1st half of the finished buckets, `trendOf` in `lib/stats.ts`). Only metrics with data show. Sits just above the calendar.
6. **Activity calendar** (`TypeHeatmap`; `Heatmap`, `TypeHeatmap` and `FeelHeatmap` share `DayGrid` in `charts/Charts.tsx`): each day coloured by type (two sessions = split square).
7. **Flare-ups** (`Flares.tsx`, `lib/flares.ts`): pain as episodes, not a line. Per tracked area: "Calm N days" or "Flared N/10", a day strip (calm / aware / flare / no check), and its flare episodes (a flare = a day at 4/10+; days within 3 of each other are one episode) with peak and length. After a flare the primary area is tested by a tour (3/10 or less during, 0 next morning), then "Call it settled" resolves the area (undo from Body, Track again). **Fatigue** (`FatigueStrip` in `Flares.tsx`): a day strip for the range (green 0-3, amber 4-6, red 7+), average and wiped days. Then **Tours** (`TourVert` in `Trends.tsx`: each tour's vert, coloured by pain during, a dot for next morning, and a dashed "Next" bar for the next tour's target from `nextTourTarget` in `lib/rules.ts`, same rules as the green light; hidden in calm phase) with the table, and **Recent log** (14 days, "Show 30 more days").
Activity types come from `groupOf` in `lib/stats.ts`: Gym & strength (library workouts, watch gym sessions, and free-text strength, cardio, stairs and recovery sessions; touring/backcountry text counts as Backcountry ski), Resort ski, Backcountry ski, Run, Hike, Bike, Swim, Other. Each has a fixed colour and a family, and every list, legend and stacked bar uses the same order (`orderGroups`): gym (`--gymc`, purple) / ski = blues (`--ski2` resort, `--ski1` backcountry) / on foot = oranges (`--car1` run, `--car2` hike) / bike (`--bikec`, red) / swim and Other = greys (`--swimc`, `--othc`). Inside ski and on foot the most frequent in the range goes first; Other is always last. Watch gym sessions (`activities` table, migration 0010) count on days nothing gym-like was logged, unless the import linked them to a log entry. Charts: `charts/Charts.tsx`; numbers: `lib/stats.ts`.

### Year in review `/history/review/[year]` (e.g. `/history/review/2026`)
Linked from a card at the top of History ("Your 2026 in review" through February when last year has sessions, otherwise "2027 so far"; `featuredYear`). Numbers from `periodReview` in `lib/periodReview.ts` (built around a `Period` so a quarter or month review can reuse it; only years parse for now). Leans on the good stuff. Counts from the first tracked day; a year in progress ends today.
1. **Hero**: "You moved on N days", sessions, hours, weeks with something logged.
2. **KPIs** (`StatTile`): sessions (a week), active days (% of days), weeks with a workout, tour vert (or time with no tours).
3. **Highlights** (only what's worth showing): longest day streak, weeks in a row, steady weeks (3+ days), biggest month, best week, tour vert + biggest tour, pain-free next mornings, resort days, % sessions in the green, longest calm stretch without a flare, variety, go-to workout, longest session, busiest day.
4. **Month by month** (`StackedBars`, monthly) and **Your year in days** (`TypeHeatmap` over the year).
5. **What you did** (type rows) and **The quieter bits** (quietest full month, longest break, flare-ups; gentle).
6. "Talk it over with the coach" and a year switcher when there's more than one year. Tests: `npm run test:review`.

### Library `/library`
**Quick descriptions everywhere a workout shows** (`Rundown` + `Describe.tsx`): a one-liner under the name (Library rows, week tiles, Today), tap it for a short "about" (what it trains, length, effort, when it fits), tap a dotted-underlined exercise for a how-to cue. Written by `/api/describe` the first time a workout is shown (batched, 6 per call), saved on the workout (`description`, `description_version`) and rewritten when its version changes; shared ones are saved with the service key so it happens once for everyone.
Shows your workout sets only when you've picked some (Profile > Workout sets; `myWorkouts` in `lib/sets.ts`: your own + your sets + anything in your plans), with "Show all N sets" / "Just mine" and a link to change them.
Watch card (bundle the week's `.fit` files, "update watch" flags) - search + category pills - `WorkoutTile` rows that expand to the rundown with Change with coach, Download .fit, History and "Open the full page". Components: `WorkoutTile.tsx`, `Watch.tsx` (`WatchCard`, `WatchChip`, `useGarminDownload`), `WorkoutHistory.tsx`.

### Workout `/library/[id]`
One workout in full: tags (category, version, yours / "Shared · <set>", admin can change the set, "update watch"), the rundown, Change with coach and Download .fit, **Where it's used** (plan items that include it), **When you did it** (your log entries for it), **Version history** (view and restore).

### Coach topics `/coach`
The coach chat (right pane, `Chat.tsx`) is a stream of thought, one chat at a time (+ New chat, Past chats). This page is the same Q&A filed by topic (`CoachTopics.tsx`): topic list with search (titles, summaries and the words inside every Q&A), a topic read as one ongoing thread (day dividers; a composer at the bottom keeps the conversation going in it - `/api/chat` with `topic_id`, the coach sees that topic's earlier Q&As), a subtle hover "⋯" per Q&A to move it if it landed in the wrong topic, rename / delete a topic, and **Organize** (`/api/organize`) for Q&As not filed yet. Header also has "Quick start" / "Redo my intro" (`IntroSheet`), and the `IntroNudge` banner shows under it. Needs migrations 0011 and 0012; without 0012 the page says so.

### Guests `/welcome`, `/browse`, `/find` (route group `(guest)`)
What a signed-out visitor sees, with its own light header (logo, Workouts, Find a workout, Sign in, Create account). **/welcome** is the landing (hero, four points, calls to action); **/browse** is the shared library, read-only, tap one for every set and rep (anon read of `owner_id is null` workouts via RLS); **/find** asks three questions (what, how long, what gear) and shows the best three matches (`lib/finder.ts`, no AI, no account), then invites them to create an account. Anything personal (plan, log, pain, coach) needs sign-in: the proxy sends it to `/login?next=`.

### People `/people` (admin only)
One card per person, others first: their stage ("Hasn't signed in", "Stopped partway through the intro", "Has a plan, nothing logged", "Logging regularly"...), joined and last seen, a checklist of steps with dates (Added, Signed in, Talked to the coach, Intro, Has a plan / program, Logged a session, Logging regularly = 3+ sessions in 14 days), and counts: sessions 7 / 30 days, hip checks 30 days, days in the app 14 days. Built by `progressOf` in `lib/people.ts` from `/api/people` GET (`progress`), which the server admin-checks and fills from ids, dates, kinds and counts only (auth sign-ins, `coach_messages` role user, `programs.status`, home plan item count, `log_entries` kind/date, `usage_events` views) - never chat text, notes, pain or program titles. Reached from the People card on Profile and the laptop menu. Tests: `npm run test:people`.

### Login `/login`
Sign in / Create account (first name, email, password >= 8), "Continue with Google / Apple" buttons only when `NEXT_PUBLIC_AUTH_PROVIDERS` lists them (the provider must be switched on in Supabase first), forgot password (emails a link, then set a new one on Profile), email sign-in link, and a "just looking" link to /browse. `?next=` is kept through sign-in and `/auth/callback`. **Sign-ups are closed for now:** every "Create account" link opens a "Coming soon" card (browse / find / sign in) until `NEXT_PUBLIC_SIGNUPS_OPEN=1` is set (and "Allow new users to sign up" is on in Supabase - the app flag alone does not stop the API). A new account gets (migration 0013) an empty home plan, the build phase and the shared travel set; the coach builds the rest.

### Profile `/account`
**About you** (name, birthday with age, height, time zone - "This device" or a picked zone, migration 0018 - what you like to do, goals), **Weight** (latest, target, distance to target, a line over time, log a weight for any date, recent entries), **What your coach knows** (`IntroCard` in `AboutYou.tsx`: the intro interview's answers - likes, dislikes, injuries, schedule, equipment, experience, watch - editable, "Quick start" / "Redo my intro" open the quick intro sheet), **Workout sets** (`SetsCard`: toggle the shared sets you use), **Sign-in and security** (email and providers, sign out, set/change password), **How you use Cairn** (`UsageCard` in `Usage.tsx`: Week/Month/Quarter, a table of screens - Today, History, Body, Plan always, others once opened - with visits, time, days used, last opened; tap a screen for taps by card and its most tapped controls), and for the admin **People** (`People.tsx` -> `/api/people`: everyone on Cairn with joined / last log / their stage, "See how far everyone's got" to `/people`, add someone by name + email + a note for their coach, copy a one-time sign-in link, new link, edit the coach note). The coach reads all of it (`lib/profile.ts` `profileLine` + `introLines`, and the invite note) and can log a weight or update the target/interests (`log_weight`).

**People and onboarding.** Sign-ups stay closed; the admin adds people on Profile (`/api/people`, service role key, admin-checked). That creates a confirmed account (the 0013 trigger gives them an empty plan, build phase and the travel set) and returns a sign-in link (`/auth/callback?token_hash=...`, works on any device, about an hour). A new person (`profiles.onboarded_at` null) gets the **quick intro** (2026-12-28; the long chat interview tired people out): Today shows "Meet your coach" (or "Finish your intro" if they started in chat), the coach pane offers "Quick start (a few taps)" / "Chat instead" / "Skip it". The form (`IntroSheet`) marks the intro done and hands the answers over in one message; the coach asks nothing more. Chatting instead, the coach asks at most 3 short questions (goal, week, pain now), saves as it goes (`save_intro`, done at the end), picks their sets (`set_library_sets`), then designs 3-5 new workouts just for them (their own, with Garmin steps) and proposes a program with week 1 built on them - one card to save. Library workouts only where they truly fit (a set the invite note says to lead with, the travel set). **Workout sets:** a shared workout's set is `workouts.collection`, else its category (`lib/sets.ts`); `profiles.library` lists the sets someone uses (null = all). The admin's coach can add workouts straight to the shared library in a set (`propose_workout` `shared` + `set`).

### Ops from the terminal (`scripts/ops/`)
Instead of the Supabase and Vercel dashboards. Tokens live in `.env.local` (git-ignored): `SUPABASE_ACCESS_TOKEN`, `VERCEL_TOKEN`, `VERCEL_PROJECT` (+ `VERCEL_TEAM_ID` for a team). `npm run ops:migrate` applies pending `supabase/migrations/*.sql` (dry run by default, `-- --apply`; remembers them in `public.cairn_migrations`; one-time `-- --baseline 0013` for what was run by hand); `.github/workflows/migrate.yml` does the same when a migration reaches `main`. `npm run ops:auth -- show | signups on|off | confirm on|off | urls <site>` changes Supabase Auth settings. `npm run ops:vercel -- list | set KEY VALUE | remove KEY` manages env vars (NEXT_PUBLIC_* need a redeploy: push to main).

### Watch import (`npm run garmin:import`, on Dave's computer)
Copy the watch's `GARMIN/Activity/*.fit` (or a Garmin export) into `data/garmin-watch/` (git-ignored; copying everything every time is fine). `npm run garmin:import` is a dry run: it says how many it skips (already in Cairn; `--all` lists them), then what it found - sessions to pair with what you logged (adds the watch's time / HR / calories), sessions to log as new, and watch-only gym sessions. `-- --apply` saves and ends with a "Done: paired / logged / kept" line. Files are read by `lib/garmin/activityFit.ts` (session totals + the structured workout followed), matched by `lib/garmin/reconcile.ts` and saved by `lib/garmin/importWrite.ts` (log entries + `activities` rows linked by `log_entry_id`). Re-running never duplicates. With Claude Code on that computer: the `import-watch` skill (`.claude/skills/import-watch`) runs it and asks before saving. The watch details show under logged entries on Today and day pages (`WatchLine`). Resort ski days show runs, vert down and top speed instead of "ft up" (that is mostly lifts); tours show ft up first, then ft down and top speed; runs come from the watch's ski run splits (or downhill laps on older watches). Re-running the import fills those in for activities imported before (migration 0019).

### Program planning rules
- **Planned weeks start by themselves.** The coach plans later weeks only (after the current one), stored as `draft` rows; the screens just say "Planned" (no "draft" wording anywhere). When a planned week arrives it becomes the live plan automatically (`weekToStart` in `lib/programWeeks.ts`, run from `AppProvider`), or early with "Start it now" on the week page. While traveling it waits for the return date. Re-planning replaces planned weeks and bumps the revision; nothing is deleted.
- **Program weeks run Monday to Sunday** (`mondayOf`, `weekRange` in `lib/programs.ts`). A program started mid-week has a short week 1 that ends Sunday; week 2 starts Monday. In a short week 1 only the plan days that fall in it (`itemsInWeek`, walking the plan's weekday labels) are shown and counted; the rest carry into next week. Logged sessions that aren't in the plan show as "not in the plan".
- **What counts as done.** A planned day with a workout, a tour, or an activity word in its title (run, jog, bike, hike, swim, walk, ski, resort) is matched to what was logged that week. An optional activity filed as a rest day ("Rest or an easy resort half day") turns green and counts if you did it; otherwise it stays a rest day.
- **Week status.** Finished week: 80%+ of planned days logged = Done, 50%+ = Partly done, less = Missed. Current week: compared with how much should be done by now - more than one day behind = Behind, more than one ahead = Ahead, else On track. Pain over 3 during a session adds a flag. Each logged session counts for one planned day.
- **Suggestions.** `programNudge` offers "plan ahead" when no later week is planned, and "re-plan" when the program is behind or flagged and the drafts weren't redone since. Re-plan is always the person's tap (or the coach's offer); never automatic. "Not now" is remembered on the device.
- **Tone.** The person is fluid: a plan in place is good news. Show it (`ProgramAhead`), never nag about a built week, and the coach celebrates wins and nudges one small step without guilt for misses or changes.
- Without migration 0009 (`weekPlansReady` false) the planning features hide and the program pages say a database update is needed.

## 7. UI conventions
- Page: `.page` > `PageHeader` (h1, the page's control, and the coach button) > `.two` columns of `.stack`s of `SectionCard`s. A few cards stay hand-written because their header is special (the Up next card, quick check-in, recap, stat tiles, login).
- Styling: no one-off `style={{...}}`. Use the utility classes in `globals.css` (`m0`, `muted`, `small`, `nowrap`, `gap-6`, `self-start`, `between`, `strike`, `tbl`, `textinput`, ...) or a named component class. Inline style is only for computed values (bar widths, `flex-grow` by weeks, tooltip position); there are 7 today.
- Small labels: `PainChip` / `FeelPill` / `VertPill` show a **value**; `Tag` shows a **label** (category, status).
- Pain colours: 0-3 green, 4-6 amber, 7-10 red (`painClass`). Feel: Rough red, OK grey, Good green, Great solid green.
- Rest days are grey and dashed; tours use the accent colour; days before tracking began are faded.
- Destructive actions (deletes, "start over") use `ConfirmButton`: tap, then tap again. No browser pop-ups. Reversible actions (Pause, Back to calm-down) don't ask. Nothing the coach suggests saves without a tap.
- Charts: brand teal for single-series; validated blue / orange (`--s1`, `--s2`) for two series; direct labels plus a "View as table".
- Dates: use `lib/format.ts` (browser locale). Text sent to the coach is built server-side in `en-US` on purpose. History starts at the first tracked day, never before it.
- Nothing in the UI or code may assume one person: no hip, ski or SKI1 wording outside that person's own data (shared library workouts are data, not UI).

## 8. Cleanup backlog
Done (2026-11-28):
- [x] One `WorkoutTile` (row + card) for Library and the program week; DayView uses `WorkoutRundowns`. The coach's diff card and the version viewer stay separate on purpose (they show differences, not a workout)
- [x] One `lib/format.ts` for dates (the remaining `en-US` spots are server-side coach text on purpose)
- [x] Shared `PainPicker` / `FeelPicker`; one pain line chart (`PainLine`); `PainChart.tsx` removed
- [x] One `ConfirmButton`; the browser `confirm()` calls are gone
- [x] One label family: `PainChip` / `FeelPill` / `VertPill` (values) and `Tag` (labels)
- [x] `SectionCard` and `PageHeader` everywhere they fit; the coach button is "Ask coach" on every page, with a page-specific prompt
- [x] "Log something else" is one shared block (`LogShortcuts`)
- [x] Dave-specific defaults removed: "<area> flared?" follows the primary pain area, "Log a workout" starts on the last workout logged, the log sheet says "Pain during", the chat placeholder uses a real workout (checked by signing in as a brand-new member: no hip wording on any screen)
- [x] Program pages with clickable phases, a week page and a workout page; program weeks kept (0008)
- [x] Plan page slimmed from 8 tiles in two tabs to 4 (Programs, This week, Goals, Right now): travel and rehab mode merged into `RightNow`, the duplicate "Log something else" and the Past tab removed
- [x] One editable full log (History > Log). Plan > Past is gone; the day page lists that day's entries and Body shows notes only
- [x] Inline styles: 90 down to 7, all computed (checked with a pixel diff of 9 pages before and after: identical)

Still open:
- [ ] Hand-written cards that could use `SectionCard` with a richer header: QuickCheck, Recap, StatTile
- [ ] Plan ahead: let the coach draft several future program weeks at once (the week page can already show them once saved)
- [ ] `review.ts` still has its own small date helpers (server-side, kept so the coach text is stable)
- [ ] One chart vocabulary across History and Body (Dave, 2026-12-19): point in time = `StatTile`, over time = trend line / bars with the same range picker, composition = stacked bars, day-by-day = calendar grid (`DayGrid`), comparison = split bars. Body now reuses `StatTile`, `DayGrid` and the range picker; still to align: `PainLine` vs History's `PainTrend`, and `KpiVisuals` once Dave picks from the trial row

## 9. Changelog
- 2026-11-28 - Initial site map and component inventory; cleanup backlog from the audit.
- 2026-11-28 - Shared components (`ui.tsx`, `format.ts`, `WorkoutTile`); new routes `/library/[id]`, `/plan/program/[id]`, `/plan/program/[id]/week/[n]`; clickable phases; migration 0008 `program_weeks`; Dave-specific defaults removed; backlog updated.
- 2026-11-28 - Plan page slimmed to 4 tiles (new `RightNow`; Past tab and duplicate log shortcuts removed); inline styles 90 to 7 via utility classes, verified identical by pixel diff; backlog updated.
- 2026-11-28 - Plan ahead / re-plan / week status / week versions: migration 0009, `programWeeks.ts` rules, `propose_program_weeks` tool, `ProgramNudge`, `PlanItems`, `WeekStatus`, `VersionList`, `WeekHistory`; program and week pages updated; recap mentions the suggestion.
- 2026-11-28 - Program with a planned week no longer offers "Build this week" (Check in / Adjust this week / Use the draft instead); new `ProgramAhead` "you're set" tile; gentler re-plan copy; coach and recap encourage.
- 2026-11-28 - Program pages share one layout (program card + phases always on top; only the week changes); `PhaseExplorer` (goal, "coming out" feel, weeks, workouts per phase); short day rows; phases carry an optional `outcome`; program-row buttons one size; "You're set" tile is now an entry (links to each week).
- 2026-11-28 - Today: right column is Quick check-in > program tiles (banner / suggestion / "You're set") > Recap > Log something else; the "You're set" tile is slimmer.
- 2026-11-28 - Today: program tiles are full width right under the day strip, then the workout; right column is Quick check-in > Log something else > Recap. Quick check-in says "all set - update any time" (one per day, the last answer wins).
- 2026-11-28 - Instant taps: `run(fn, fail, optimistic)` and `lib/optimistic.ts`; check-ins, plan ticks, phase, At home, entry edit/delete, pain areas and program status update the screen immediately. Slower multi-step actions (log, skip, next week, use a draft) still wait for the save.
- 2026-11-28 - Today: "Log something else" moved inside the workout tile (Up next and Done cards) as one quiet row; the separate tile is gone.
- 2026-11-28 - Garmin history import: `scripts/garmin_sessions.py` (reads watch .fit session summaries), `scripts/garmin-import.mts`, migration 0010 `activities`; 83 activities (Jan-Nov 2026) imported as log entries.
- 2026-11-28 - History redesigned around variety: This week strip, Variety KPI, stacked sessions by activity type (weekly or monthly), By activity rows with last-done, typed calendar, shorter recent log; activity groups and colours in `lib/stats.ts`; `activities` loaded in `loadAll`.
- 2026-11-28 - History: the continuous pain chart and Body-areas sparklines are replaced by Flare-ups (episodes, calm streak, tour validation, "Call it settled"); `lib/flares.ts`.
- 2026-11-28: History activity colours grouped by family - ski types share blues, bike/run/hike share oranges.
- 2026-11-28: Coach: no more pre-filled text (starter pills send straight away; a button's topic shows as a removable chip in front of what you type). New chat + Past chats list (migration 0011 `coach_threads`).
- 2026-11-28: Program weeks are Monday-Sunday; a mid-week start gets a short week 1 (only its own plan days count), so a log from before the plan no longer ticks a later day.
- 2026-11-28: Today: the workout rundown is always shown (removed `Collapsible` and Show/Hide workout); "Or log:" shortcuts stay on one row on phones.
- 2026-11-28: Today: once you've logged, the Done card keeps showing the workout(s) you did (rundown), same as past days.
- 2026-11-28: Today/day pages: the day strip is a fixed Monday-Sunday week (it no longer re-centres on the selected day).
- 2026-11-28: Day pages: the heading is the week ("This week" or "Nov 23 - Nov 29") with week arrows; the selected day is highlighted in the strip. "Back to today" shows on phones too.
- 2026-11-28: Day strip fits the screen (no sideways scroll) and swiping it left/right changes week, same as the arrows.
- 2026-11-28: Day strip and future days show the drafted weeks' plan for later program weeks (by weekday), not just the rest of the live plan.
- 2026-11-28: Future days show drafted weeks in travel mode too (they were hidden while traveling).
- 2026-12-02: Watch import rebuilt: `npm run garmin:import` reads .fit files straight from `data/garmin-watch/` (no Python step; `scripts/garmin_sessions.py` removed), matches them to the log (`lib/garmin/reconcile.ts`: a followed Cairn workout keeps its name, logged sessions get time / HR / calories, unlogged ones are logged), shows only what's new, saves with `--apply`. `WatchLine` under entries; linked watch gym sessions aren't counted twice; a plan day marked skipped turns done when its session shows up later. Claude Code skill `import-watch`. Tests: `scripts/test-watch.mts`.
- 2026-12-02: Plan catch-up also counts days the plan lists that happened before it was saved (the coach often writes a plan midweek starting with the days already done): an item labelled with a weekday takes a session from that weekday in the week before the save, one with a date ("Sat 12/5") only that date (`dayFits` in `lib/rules.ts`).
- 2026-12-02: Plans no longer get stuck on a missed day: a logged session ticks the first matching item among the next 3 (passed-over items = skipped), and on load `planCatchUp` applies sessions logged since the plan was saved (`AppProvider`). Matching also knows plan titles and activity keywords (run, bike, hike, swim, walk, ski, stair).
- 2026-11-29: History: removed the "Tracking started ..., so that's where this view begins" note; the Sessions tile already says "since <date>".
- 2026-11-29: History "per week" averages over the weeks the range actually covers (`Window.spanWeeks`): with under a year of history, Year (and Quarter) match Max instead of dividing by 52 (13). "vs the weeks before" still compares full ranges. Tests in `scripts/test-stats.mts`.
- 2026-11-29: Day header link is just "Today" and the day reads "Mon, Nov 30", so the header stays on one line. Pull to refresh with a spinner in the home-screen app (`PullToRefresh`).
- 2026-11-29: Taper before Monday/Tuesday events: training ends the Sunday before (`trainingEnd` in `lib/programs.ts`), so the last program week is the taper and the event days show as "Event week" (taper holds, nothing to plan, over only once the date has passed). The coach gets a week-by-week calendar for the active event program. Planned weeks past the new end trigger a "Line the plan up with your event" re-plan suggestion.
- 2026-11-29: No more drafts in the UI: weeks planned ahead say "Planned" and start by themselves when their week arrives (after the return date if traveling). "Use the draft" banner/buttons removed; "Redraft"/"Draft this week" are now "Rework"/"Plan this week". The coach calls them planned weeks.
- 2026-11-29: Day strip centres on the selected day again (3 days either side), so tomorrow is always one tap away; the heading is the day ("Today" / "Monday, Nov 30") and the arrows move a day. Replaces the fixed Monday-Sunday strip and week heading from 2026-11-28.
- 2026-11-29: While traveling, future days show the travel set until the trip's return date; later program weeks (drafted or live) take over from that date. No return date = still traveling, travel set carries on. Days from a drafted week say "Draft", not "Planned".
- 2026-11-28: Goal day: the day an active/paused event program aims at (`target_date`) gets a "★ Goal day" tile (title, goal, days to go, plan with the coach) on its day page and a gold-edged "★ Goal" tile in the strip.
- 2026-11-28: Program page dashboard: "Where you stand" gauges (green/amber/red) and one tile per phase with its weeks as a Monday-Sunday grid (planned, done, missed, goal day); replaces the phase pills.
- 2026-11-28: Opening a page scrolls to its top (`Shell`); moving between the weeks of one program keeps your place.
- 2026-11-28: Coach pane can be widened (drag its left edge, arrows, double-click for wide/normal; remembered). New `/coach` page "Coach topics": Q&As filed by topic (migration 0012, `/api/organize`), search across topics and chats, read a topic like a chat, move a Q&A to another/new topic, rename/delete topics. Reached from "Topics" in the coach pane header.
- 2026-11-28: Laptop menu: hover the three lines to peek at the menu (overlays the page, closes when the mouse leaves); click to pin it open as before.
- 2026-11-28: Coach pane header is just "Coach" + a close button; the toolbar under it is + New chat / Past chats / Topics (pills). On laptop the cairn logo is the menu button (hover to peek, click to pin) instead of three lines.
- 2026-11-29: Coach topics: two-pane (wide list + ongoing thread with day dividers and a composer to continue the discussion in the topic); "Move to" is now a subtle hover ⋯; header buttons same size.
- 2026-11-29: The "Ask coach" header buttons never send anything: a whole question becomes a tappable pill in the coach pane (tap to ask), an unfinished sentence becomes the topic chip. Action buttons (Build this week, Use the draft...) still send.
- 2026-11-29: Accounts for anyone: guest landing/browse/find, sign-up with password (Google/Apple buttons behind an env flag), password reset, `?next=`, profile page (birthday, height, interests, goals, weight over time), `log_weight` coach tool, migration 0013 (new signups start with an empty plan in the build phase).
- 2026-11-29: Sign-ups closed behind a "Coming soon" card (`NEXT_PUBLIC_SIGNUPS_OPEN`); guest pages and sign-in stay.
- 2026-11-29: Ops scripts (`scripts/ops/`): apply migrations, change Supabase Auth settings and Vercel env vars from the terminal; migrate workflow on merge to main.
- 2026-11-30: Workout cards end with one footer (`cardfoot`): "Change this workout with the coach" (opens the coach with suggestion pills, nothing sent - `suggestCoach`) and "Or log:" shortcuts; a day that already has entries says "+ Log more" instead of a big button.
- 2026-11-30: Top bar: the page title replaces the "Cairn" wordmark, **Ask coach** is a top-bar button on every page (opens the coach with that page's suggestion as a tappable pill - `usePageMeta` / `PageHeader` register it; the per-page Ask coach buttons and title rows are gone), and Home / Traveling is a quiet chip that opens a short explanation (`ModeMenu` in `Shell.tsx`). History's "This week" is now "Last 7 days" with today at the far right.
- 2026-11-30: Trips (migration 0014): plan trips ahead (place, dates, gym or not, jogging); Plan page card with "Plan around it" (asks the coach to adapt the program weeks the trip touches), Today banner when one starts (offers travel mode), a plane marker on trip days in the day strip, `add_trip` coach tool, and trips in the coach's context (`lib/trips.ts`).
- 2026-12-07: Fatigue 0-10 (migration 0017, `lib/fatigue.ts`): a row in the Quick check-in, a Fatigue card on Body (trend, recent days, move a fatigue-like pain area over), a strip on History, `log_fatigue` coach tool (single days or ranges), and fatigue in the coach's and the recap's context. Tests: `npm run test:fatigue`.
- 2026-12-07: Activity icons (`ActivityIcon.tsx`, one colour): "Or log" is now four tap tiles (Tour, Resort, Workout, Rest) and the program plan grid shows an icon on each day.
- 2026-12-07: Resort ski is its own activity (`RESORT` in `lib/rules.ts`): "Resort ski" in the log sheet and the "Or log: tour · resort · workout · rest" shortcuts, vert on resort days (log and edit), plan days titled "Resort ski ..." get credit and a ski-blue edge in the program grid, and the coach plans resort days as real ski sessions (never rest).
- 2026-12-07: Resort days get credit: "resort" is an activity word for plan matching, and an optional activity on a rest day turns green (counts) when it was logged (`matchWeek` bonus).
- 2026-12-07: Quick workout descriptions (migration 0016, `/api/describe`, `Describe.tsx`): one line under every workout name, tap for more, tap an exercise for how to do it.
- 2026-12-07: The intro ends with a starter set of new workouts designed for the person (not just library reuse), bundled into the program card.
- 2026-12-07: People (migration 0015): admin invite on Profile (`People`, `/api/people`, one-time sign-in link, note for their coach); coach intro interview for someone new (Today "Meet your coach", intro starters, `save_intro`, `IntroCard` on Profile); workout sets (`lib/sets.ts`, `SetsCard`, Library shows your sets, `set_library_sets`, admin `propose_workout` shared + set, set on the workout page). Tests: `npm run test:sets`.
- 2026-12-02: Coach pane: fixed text running off the right edge (long suggestion pills widened the pane's column); the message box grows as you type (`AutoTextarea`, also in Coach topics; Enter sends on a computer, new line on a phone) and keeps a half-typed message across reloads; after 8 hours of quiet (1 hour when a button brings a new subject) the coach opens a fresh chat with a one-tap "Continue" link to the last one.
- 2026-12-07: History's top strip follows the range: Last 7 days (4 weeks), Last 13 weeks (Quarter), Last 12 months (Year and Max).
- 2026-12-07: History top strip: week and month columns are shaded by days with a workout (out of 7 / the month's days) instead of dots.
- 2026-12-08: Plan page: the week card is "This week" (aside "Program wk 3 · 1 of 7 done") instead of the old prototype counter ("Week 1", `state.week`), and the Programs card's phase bar is no longer a set of links (tapping a phase jumped to another page); "See the whole program" is the way in. Today's "Week N done" is "This week's plan done".
- 2026-12-10: Plan catch-up is scoped to the plan's week (`planWindow` in `lib/rules.ts`): a program week only takes sessions from its own Monday-Sunday, a home plan from the Monday of the week it was saved, a travel plan still the week before the save. Before, last week's sessions ticked this week's items on the same weekdays, so midweek the plan read as done and offered next week. Marks already left that way on a program week are cleared and the week caught up again. Tests in `npm run test:travel`.
- 2026-12-14: Dates on the server follow the user's time zone: the browser keeps its zone in a `tz` cookie and `/api/chat` and `/api/recap` run inside `withUserTz` (`lib/requestTz.ts`), so `todayISO()` there is the local day (fallback `HOME_TZ` America/Denver, never UTC). Before, something logged through the coach in the evening landed on tomorrow. The coach's `log_session` won't log the same thing twice on one day. Day strip tiles list every session of the day ("Resort+EZ4").
- 2026-12-14: Today and day pages: the "Notes" card is now "Logged" / "Logged today", shown whenever the day has entries (today too, above the Recap), so any session can be edited or deleted from its own day. Before, delete was only reachable from History > Recent log.
- 2026-12-14: Time zone on the Profile (migration 0018 `profiles.time_zone`, "This device" by default). `todayISO()` follows it in the browser and on the server (`userTz` in `lib/rules.ts`, `withUserTz` in `lib/requestTz.ts`: profile zone, else the browser's `tz` cookie). Replaces the America/Denver fallback from earlier today.
- 2026-12-14: Resort ski stats from the watch: runs, vert down and top speed (migration 0019 `activities.runs`, `max_speed`; `activityFit.ts` reads ski run splits/laps). Resort days no longer show the lift ascent as "ft up". Re-running `npm run garmin:import` backfills earlier imports.
- 2026-12-14: History > Ski stats: a card each for backcountry and resort ski (totals, averages, biggest day, top speed) for the selected range (`ActivityStats.tsx`, `activityTotals` / `TILE_SETS` in `lib/stats.ts`, built to take more activity types). Tour watch lines add ft down and top speed after the climb.
- 2026-12-19: The week follows what was done (`lib/weekDone.ts`): when the coach proposes this week's plan, every day already past (and anything logged today) becomes what was actually logged that day - a tour on a planned rest day is the tour, a different workout is that workout (`restateDoneDays`, applied server side in `propose_plan_change`). The coach also gets a "This week so far" line (each day's sessions and the item they ticked). A library workout no longer counts as an activity keyword match ("SKI3" isn't a "Resort ski" day). Plan cards drop the "Replaces" line once saved, since it showed the plan after the save. Tests in `npm run test:weekdone`.
- 2026-12-19: History activity families regrouped: gym, ski (blues), run/hike (oranges), bike (red), swim/other (greys), in that order everywhere (`orderGroups`), most frequent first inside ski and run/hike. By activity draws a darker line between families and lists what's in Other.
- 2026-12-19: History trends: a Trends card (sessions, time, tour vert, miles per week/month with "lately vs earlier"), a tour vert chart with pain colours and the next tour's target, and a weeks-in-a-row streak on Active days. `Sess.mins` and bucket mins/vert/miles in `lib/stats.ts`.
- 2026-12-19: `groupOf` puts named strength sessions ("Heavy Shoulders Legs", "Full Body"), Cardio, stairs and recovery sessions in Gym & strength and touring text in Backcountry ski, so Other is only what's truly other (e.g. Tennis).
- 2026-12-19: History: a second, visual KPI row under the KPIs (`KpiVisuals.tsx`: active-days ring, sessions a week vs 7, variety and pain split bars) for Dave to choose from; Trends moved to just above the Activity calendar.
- 2026-12-19: Body rework: range picker (Week/Month/Quarter/Year/Max), pain and fatigue charts follow it, "How you've felt" calendar heat map, "When pain rises" (`lib/bodyTrends.ts`, `PainRises.tsx`), day-by-day rows moved to a "Daily numbers" table at the bottom (Fatigue card lost its 14-day list). Calendar heat maps share `DayGrid`. Tests: `npm run test:body`.
- 2026-12-19: Nav order Today, Plan, Body, History, Library (Dave). Coach left the laptop menu (the top bar has "Ask coach"); the phone tabs keep it second.
- 2026-12-19: Usage tracking: page views (time on screen) and taps per card go to `usage_events` (migration 0020, `lib/usage.ts`, `Usage.tsx` in `Shell`); Profile shows "How you use Cairn" so unused screens and tiles can be cut. Tests: `npm run test:usage`.
- 2026-12-28: Watch import: a plain gym session pairs with a mixed logged session like "Run + rings circuit" (PR 74). Import output reworded: skipped count first, then "Found N on the watch to bring into Cairn" grouped as pair / log new / watch-only, and a "Done: ..." line.
- 2026-12-28: Shared Austin workouts ATX Rings Run and ATX Hill Run (migration 0021, category ATX, shown as "Austin" in stats). Run steps are lap-button steps; the hill run distance is still to fill in.
- 2026-12-28: ATX Rings Run: the ankle weight exercise is a standing march, not a knee drive (migration 0022).
- 2026-12-28: People page `/people` (admin): each person's progress from added to logging regularly, with sessions, checks and days in the app (`lib/people.ts`, `/api/people` GET `progress`, admin-checked, counts only). Linked from the Profile People card (which now shows each stage) and the laptop menu. Tests: `npm run test:people`.
- 2026-12-28: Quick intro: the long intro interview is now a tap-to-answer sheet (`IntroSheet`, `lib/quickIntro.ts`) and the coach builds a starter week straight from it, then you tweak in chat; the chat path asks at most 3 questions. "Finish your intro" for people who started (answers kept), "Time for a refresh?" after 4 weeks with no plan change (`IntroNudge` on Today, Plan, Coach topics), "Quick start" / "Redo my intro" on Plan, Coach topics, Profile and the coach pane. Tests: `npm run test:intro`.
- 2026-12-28: Library rows open their details underneath again (full width). The row used `.wrow`, which the program week grid also uses, so the details sat squeezed beside the list; the Library row is now `.lrow`.
- 2026-12-28: Logging only credits the plan's own week: the log sheet ("Done - log it" and any other log) and the coach's `log_session` check `inPlanWindow` (`lib/rules.ts`) before ticking an item, so on a Monday before the new week starts, a session doesn't tick last week's leftovers. A plan's save day (`planSavedDate`) is its `updated_at` in the user's time zone, not UTC. Next week on a Sunday: `propose_plan_change` takes `week: "this" | "next"` (required on Sundays); "next" becomes the program's planned next week, or with no program a home plan with `starts_on` next Monday (migration 0023), so this week's sessions never fill it in. Plan cards show "starts Mon 1/4". Tests in `npm run test:travel`.
- 2027-01-01: Year in review `/history/review/[year]` (`lib/periodReview.ts`, linked from a card at the top of History): hero, KPIs, highlights (streaks, steady weeks, best month/week, big days, tours, pain in the green), month by month, the year as a calendar, what you did and the quieter bits. Usage tracks it as "Year in review". Tests: `npm run test:review`.
