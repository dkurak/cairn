"use client";
import { useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useApp } from "@/components/AppProvider";
import { StackedBars, StatTile, TypeHeatmap, TypeLegend } from "@/components/charts/Charts";
import { AskCoachButton, PageHeader, SectionCard } from "@/components/ui";
import { periodOf, periodReview, reviewYears, type Review, type Run } from "@/lib/periodReview";
import { daysBetween, parseISO as parse, shortDate as md } from "@/lib/format";
import { groupInfo, weekStart, type GroupKey } from "@/lib/stats";

const n0 = (v: number) => Math.round(v).toLocaleString();
const plural = (n: number, one: string, many = one + "s") => `${n0(n)} ${n === 1 ? one : many}`;
const monthName = (d: string) => parse(d).toLocaleDateString(undefined, { month: "long" });
const span = (r: Run) => (r.start === r.end ? md(r.start) : `${md(r.start)} - ${md(r.end)}`);
const weekSpan = (r: Run) => `${md(r.start)} - ${md(addSix(r.end))}`;
const addSix = (monday: string) => { const d = parse(monday); d.setDate(d.getDate() + 6); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const groupFamily = (k: GroupKey) => groupInfo(k).family;
const hours = (mins: number) => (mins >= 600 ? n0(mins / 60) : (mins / 60).toFixed(1));

type Highlight = { key: string; value: string; title: string; sub?: string };

/** The good stuff first: consistency, best stretches, big days, what you kept coming back to. */
function highlightsOf(r: Review): Highlight[] {
  const h: Highlight[] = [];
  if (r.dayStreak && r.dayStreak.length >= 3) h.push({ key: "days", value: String(r.dayStreak.length), title: "days in a row", sub: `Your longest streak, ${span(r.dayStreak)}` });
  const sameStretch = !!r.weekStreak && !!r.steadyStretch && r.weekStreak.start === r.steadyStretch.start && r.weekStreak.length === r.steadyStretch.length;
  if (r.weekStreak && r.weekStreak.length >= 3) h.push({ key: "weeks", value: String(r.weekStreak.length), title: "weeks in a row", sub: `${sameStretch ? "3+ days every one of them" : "Not one blank week"}, ${weekSpan(r.weekStreak)}` });
  if (r.steadyStretch && r.steadyStretch.length >= 2 && !sameStretch) h.push({ key: "steady", value: String(r.steadyStretch.length), title: "steady weeks in a row", sub: `3+ days every week, ${weekSpan(r.steadyStretch)}` });
  if (r.bestMonth) h.push({ key: "month", value: monthName(r.bestMonth.start), title: "your biggest month", sub: `${plural(r.bestMonth.activeDays, "active day")}, ${plural(r.bestMonth.sessions, "session")}` });
  if (r.bestWeek && r.bestWeek.activeDays >= 4) h.push({ key: "week", value: `${r.bestWeek.activeDays} of 7`, title: "days in your best week", sub: `Week of ${md(r.bestWeek.start)}, ${plural(r.bestWeek.sessions, "session")}` });
  if (r.tours.count) h.push({ key: "tours", value: n0(r.tours.vert), title: `ft of skinning in ${plural(r.tours.count, "tour")}`, sub: r.tours.biggest ? `Biggest day ${n0(r.tours.biggest.vert)} ft on ${md(r.tours.biggest.date)}` : undefined });
  if (r.tours.withNextAm >= 2 && r.tours.cleanMornings) h.push({ key: "clean", value: `${r.tours.cleanMornings} of ${r.tours.withNextAm}`, title: "tours with a pain-free next morning", sub: "That's the green light working" });
  if (r.resort.days) h.push({ key: "resort", value: String(r.resort.days), title: `resort ski ${r.resort.days === 1 ? "day" : "days"}`, sub: [r.resort.downFt ? `${n0(r.resort.downFt)} ft down` : "", r.resort.topMph ? `top speed ${r.resort.topMph} mph` : ""].filter(Boolean).join(", ") || undefined });
  if (r.pain.painted >= 5) h.push({ key: "green", value: `${Math.round((r.pain.green / r.pain.painted) * 100)}%`, title: "of sessions in the green", sub: `${r.pain.green} of ${r.pain.painted} at 3/10 pain or less` });
  if (r.pain.calmRun && r.pain.calmRun.length >= 14) h.push({ key: "calm", value: String(r.pain.calmRun.length), title: "days without a flare-up", sub: `${r.pain.area ? `${r.pain.area}: longest` : "Longest"} calm stretch, ${span(r.pain.calmRun)}` });
  if (r.variety >= 3) h.push({ key: "variety", value: String(r.variety), title: "kinds of activity", sub: r.groups.filter((g) => g.key !== "other").map((g) => g.label).join(", ") });
  if (r.favorites.length) h.push({ key: "fav", value: r.favorites[0].what, title: "your go-to workout", sub: r.favorites.map((f) => `${f.what} ${f.n}x`).join(", ") });
  if (r.longestSession && r.longestSession.mins >= 60) h.push({ key: "long", value: `${hours(r.longestSession.mins)} h`, title: "longest session", sub: `${r.longestSession.what}, ${md(r.longestSession.date)}` });
  if (r.busiestDay && r.busiestDay.n >= 3) h.push({ key: "busy", value: String(r.busiestDay.n), title: "sessions in one day", sub: `${md(r.busiestDay.date)}: ${r.busiestDay.whats.join(", ")}` });
  return h;
}

export default function PeriodReviewPage() {
  const { period: key } = useParams<{ period: string }>();
  const { data, today } = useApp();
  const period = periodOf(key);
  const r = useMemo(() => (period ? periodReview(data, period, today) : null), [data, period?.key, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const years = useMemo(() => reviewYears(data, today), [data, today]);
  const label = period?.label ?? key;
  const title = r && !r.finished ? `${label} so far` : `${label} in review`;
  const next = String(Number(label) + 1);
  const back = <Link href="/history">‹ History</Link>;
  const dayNames = useMemo(() => { const m = new Map<string, string[]>(); for (const x of r?.sess ?? []) m.set(x.date, [...(m.get(x.date) ?? []), x.what]); return m; }, [r]);
  const perDay = useMemo(() => { const m = new Map<string, GroupKey[]>(); for (const x of r?.sess ?? []) m.set(x.date, [...(m.get(x.date) ?? []), x.group]); return m; }, [r]);

  const header = (
    <PageHeader title={title} back={back} coach={{ text: r?.finished ? `Look back at my ${label}: what went well, and what should I build on in ${next}?` : `How is my ${label} going so far, and what should I keep doing?` }}>
      {years.length > 1 && (
        <div className="seg" role="group" aria-label="Year">
          {years.slice(0, 4).map((y) => <Link key={y} href={`/history/review/${y}`} className={y === label ? "on" : undefined} aria-current={y === label ? "page" : undefined}>{y}</Link>)}
        </div>
      )}
    </PageHeader>
  );

  if (!period || !r || !r.sessions) {
    return (
      <div className="page">
        {header}
        <SectionCard><span className="empty">{period ? `Nothing logged in ${label} yet.` : "That isn't a year we can review."} <Link href="/history">Back to History</Link></span></SectionCard>
      </div>
    );
  }

  const highlights = highlightsOf(r);
  const partial = r.from > period.start;
  const maxG = Math.max(...r.groups.map((g) => g.count));
  const present = r.groups.map((g) => g.key);
  const quiet: string[] = [];
  if (r.quietMonth) quiet.push(`${monthName(r.quietMonth.start)} was the quietest month, with ${plural(r.quietMonth.sessions, "session")}.`);
  if (r.longestBreak && r.longestBreak.length >= 5) quiet.push(`Longest break: ${plural(r.longestBreak.length, "day")} off, ${span(r.longestBreak)}.`);
  if (r.pain.flares) quiet.push(`${plural(r.pain.flares, "flare-up")}${r.pain.area ? ` (${r.pain.area})` : ""} with ${plural(r.pain.flareDays, "day")} at 4/10 or more. You got back from ${r.pain.flares === 1 ? "it" : "every one"}.`);

  return (
    <div className="page">
      {header}

      <section className="card review-hero">
        <span className="block-label">{title}</span>
        <p className="review-big">You moved on <strong>{n0(r.activeDays)}</strong> {r.activeDays === 1 ? "day" : "days"}{r.finished ? ` in ${label}` : " so far"}.</p>
        <p className="m0">
          {plural(r.sessions, "session")}{r.minutes >= 60 ? `, ${hours(r.minutes)} hours` : ""}, and something logged in {r.activeWeeks} of {r.weeks} weeks.
          {r.activeWeeks / r.weeks >= 0.8 ? " That's a lot of showing up." : ""}
        </p>
        {partial && <p className="meta m0">Tracking started {md(r.from)}, so the year counts from there.</p>}
      </section>

      <div className="kpis">
        <StatTile label="Sessions" value={n0(r.sessions)} sub={`${(r.sessions / r.weeks).toFixed(1)} a week`} />
        <StatTile label="Active days" value={n0(r.activeDays)} sub={`${Math.round((r.activeDays / r.days) * 100)}% of ${n0(r.days)} days`} />
        <StatTile label="Weeks with a workout" value={`${r.activeWeeks}`} sub={`of ${r.weeks}`} />
        {r.tours.vert > 0
          ? <StatTile label="Tour vert" value={`${n0(r.tours.vert)}`} sub={`ft in ${plural(r.tours.count, "tour")}`} />
          : <StatTile label="Time" value={r.minutes ? hours(r.minutes) : "-"} sub={r.minutes ? `hours, from ${r.timed} timed sessions` : "no times logged"} />}
      </div>

      {highlights.length > 0 && (
        <SectionCard title="Highlights">
          <ul className="highlights">
            {highlights.map((x) => (
              <li key={x.key}>
                <strong>{x.value}</strong>
                <span className="hl-title">{x.title}</span>
                {x.sub && <span className="meta">{x.sub}</span>}
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      <SectionCard title="Month by month" aside="sessions, by activity">
        <StackedBars series={r.months} bucket="month" currentStart={r.finished ? "" : weekStart(today)} order={present} />
        <TypeLegend keys={present} />
      </SectionCard>

      <SectionCard title={`Your ${label} in days`} aside={`${n0(r.activeDays)} active`}>
        <TypeHeatmap win={r.win} perDay={perDay} names={dayNames} today={r.to} />
      </SectionCard>

      <div className="grid2">
        <SectionCard title="What you did" aside={plural(r.sessions, "session")}>
          <div className="typerows">
            {r.groups.map((g, i) => (
              <div key={g.key} className={`typerow${i && groupFamily(r.groups[i - 1].key) !== groupFamily(g.key) ? " famstart" : ""}`}>
                <span className="tname"><span className="sw" style={{ background: g.color }} aria-hidden="true" />{g.label}</span>
                <span className="ttrack" aria-hidden="true"><span className="tfill" style={{ width: `${Math.max(4, (g.count / maxG) * 100)}%`, background: g.color }} /></span>
                <span className="tmeta"><strong>{g.count}</strong> · {g.pct}%</span>
              </div>
            ))}
          </div>
        </SectionCard>

        {quiet.length > 0 && (
          <SectionCard title="The quieter bits" className="toplist">
            <ul className="quiet">{quiet.map((q) => <li key={q}>{q}</li>)}</ul>
            <p className="note m0">Every year has them. What counts is you kept coming back.</p>
          </SectionCard>
        )}
      </div>

      <div className="row">
        <AskCoachButton text={r.finished ? `Look back at my ${label}: what went well, and what should I build on in ${next}?` : `How is my ${label} going so far, and what should I keep doing?`}>
          Talk it over with the coach
        </AskCoachButton>
        {r.finished && daysBetween(period.end, today) <= 90 && years.includes(next) && <Link href={`/history/review/${next}`}>{next} so far ›</Link>}
      </div>
    </div>
  );
}
