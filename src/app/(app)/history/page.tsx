"use client";
import { useMemo, useState } from "react";
import { useApp } from "@/components/AppProvider";
import RecentList from "@/components/RecentList";
import { ActivityStats } from "@/components/ActivityStats";
import { StatTile, StackedBars, TypeHeatmap, TypeLegend } from "@/components/charts/Charts";
import Flares, { FatigueStrip } from "@/components/Flares";
import { TourVert, TrendTiles } from "@/components/Trends";
import { KpiVisuals } from "@/components/KpiVisuals";
import Link from "next/link";
import { addDays } from "@/lib/rules";
import { allSessions, areaSeries, computeStats, GROUPS, groupInfo, RANGES, weekStart, type RangeKey, type Sess } from "@/lib/stats";
import { deleteEntry, updateEntry } from "@/lib/actions";
import { nextTourTarget, primaryArea, sortedLog } from "@/lib/rules";
import { shortDate as md, parseISO as parse, weekday } from "@/lib/format";
import { PageHeader, PainChip, SectionCard } from "@/components/ui";
import { optEntry, optEntryGone } from "@/lib/optimistic";
import { featuredYear } from "@/lib/periodReview";

export default function History() {
  const { data, sb, today, run, openLog } = useApp();
  const [range, setRange] = useState<RangeKey>("4w");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [logDays, setLogDays] = useState(14);
  const st = useMemo(() => computeStats(data, range, today), [data, range, today]);
  const primary = primaryArea(data.areas);
  const periodLabel = range === "max" ? `since ${md(st.win.start)}` : st.win.clamped ? `since ${md(st.win.start)}` : `${st.win.weeks} weeks`;

  const everything = useMemo(() => allSessions(data), [data]);
  const feat = useMemo(() => featuredYear(data, today), [data, today]);
  const featDays = feat ? new Set(everything.filter((x) => x.date.startsWith(feat.year) && x.date <= today).map((x) => x.date)).size : 0;
  const prevStart = addDays(st.win.rangeStart, -7 * st.win.weeks);
  const prevCount = st.prevSessions ? everything.filter((x) => x.date >= prevStart && x.date < st.win.rangeStart).length : null;
  const sessionDelta = prevCount == null ? null : st.sess.length - prevCount;
  const dayNames = useMemo(() => { const m = new Map<string, string[]>(); for (const x of st.sess) m.set(x.date, [...(m.get(x.date) ?? []), x.what]); return m; }, [st.sess]);
  // top strip, current slot at the far right: 7 days (4 weeks), 13 weeks (Quarter), 12 months (Year and Max)
  const strip = useMemo(() => {
    type Cell = { key: string; mon?: string; label: string; aria: string; href?: string; now: boolean; sess: Sess[]; possible?: number };
    if (range === "4w") {
      const cells: Cell[] = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((d) => ({
        key: d, label: weekday(d).slice(0, 3), aria: `${weekday(d)} ${md(d)}`, href: d === today ? "/" : `/day/${d}`, now: d === today, sess: everything.filter((x) => x.date === d),
      }));
      return { title: "Last 7 days", unit: "day", cells };
    }
    if (range === "13w") {
      const cur = weekStart(today);
      const cells: Cell[] = Array.from({ length: 13 }, (_, i) => addDays(cur, 7 * (i - 12))).map((w, i) => {
        const d = Number(w.slice(8));
        // day of the Monday; the month name above it on the first column and where a new month starts
        return { key: w, mon: i === 0 || d <= 7 ? parse(w).toLocaleDateString(undefined, { month: "short" }) : "", label: String(d), aria: `Week of ${md(w)}`, now: w === cur, possible: 7, sess: everything.filter((x) => x.date >= w && x.date <= addDays(w, 6) && x.date <= today) };
      });
      return { title: "Last 13 weeks", unit: "week", cells };
    }
    const [y, m] = today.split("-").map(Number);
    const cells: Cell[] = Array.from({ length: 12 }, (_, i) => {
      const dt = new Date(y, m - 1 - (11 - i), 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      return { key, label: dt.toLocaleDateString(undefined, { month: "short" }), aria: dt.toLocaleDateString(undefined, { month: "long", year: "numeric" }), now: i === 11, possible: new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate(), sess: everything.filter((x) => x.date.startsWith(key) && x.date <= today) };
    });
    return { title: "Last 12 months", unit: "month", cells };
  }, [range, today, everything]);
  const activeDays = new Set(st.sess.map((x) => x.date)).size;
  const present = st.groupRows.map((g) => g.key);
  const inWin = sortedLog(data.log).filter((e) => e.date >= st.win.start && e.date <= st.win.end);
  const primaryChecks = primary ? areaSeries(primary, data.checks, st.win).map((c) => ({ date: c.date, p: c.pain })) : [];
  const activeAreas = data.areas.filter((a) => a.active);
  const hasData = st.sess.length > 0 || primaryChecks.length > 0;

  return (
    <div className="page">
      <PageHeader title="History" coach={{ text: "Looking at my training over this period, what do you notice and what should I change?" }} />
      <div className="seg self-start" role="group" aria-label="Time range">
        {RANGES.map((r) => <button key={r.key} aria-pressed={range === r.key} onClick={() => setRange(r.key)}>{r.label}</button>)}
      </div>

      {feat && (
        <Link href={`/history/review/${feat.year}`} className="card reviewlink">
          <span className="block-label">{feat.finished ? `Your ${feat.year} in review` : `${feat.year} so far`}</span>
          <span>{featDays} active {featDays === 1 ? "day" : "days"}. Your streaks, best month, biggest days and more ›</span>
        </Link>
      )}

      {!hasData && (
        <SectionCard>
          <span className="empty">Nothing in this range yet. Log a session or a check-in and it will show up here.</span>
        </SectionCard>
      )}

      <SectionCard title={strip.title} aside={`${strip.cells.filter((c) => c.sess.length).length} active ${strip.unit}${strip.cells.filter((c) => c.sess.length).length === 1 ? "" : "s"}`}>
        <div className={`weekstrip${strip.unit === "day" ? "" : ` n${strip.cells.length}`}`}>
          {strip.cells.map((c) => {
            // weeks and months: shaded by the share of their days with a workout (one per day counts, so a full week is 7 of 7; the current one fills in as it goes)
            const active = new Set(c.sess.map((x) => x.date)).size;
            const share = c.possible ? active / c.possible : 0;
            const label = `${c.aria}: ${c.sess.length ? (strip.unit === "day" ? c.sess.map((x) => x.what).join(", ") : `${active} of ${c.possible} days active, ${c.sess.length} session${c.sess.length === 1 ? "" : "s"}`) : "nothing logged"}`;
            const inner = strip.unit === "day" ? (
              <>
                <span className="dow">{c.label}</span>
                <span className="dots">{c.sess.map((x) => <i key={x.id} style={{ background: groupInfo(x.group).color }} title={x.what} />)}</span>
              </>
            ) : (
              <>
                {strip.unit === "week" && <span className="mon">{c.mon || "\u00a0"}</span>}
                <span className="dow">{c.label}</span>
                <span className="cnt">{active || ""}</span>
              </>
            );
            const cls = `wd${c.now ? " now" : ""}${share > 0.5 ? " dark" : ""}`;
            const shade = strip.unit === "day" || !active ? undefined : { background: `color-mix(in srgb, var(--accent) ${Math.round(12 + share * 83)}%, var(--surface))` };
            return c.href
              ? <Link key={c.key} href={c.href} className={cls} aria-label={label}>{inner}</Link>
              : <div key={c.key} className={cls} aria-label={label} title={label} role="img" style={shade}>{inner}</div>;
          })}
        </div>
        {strip.unit !== "day" && (
          <div className="shadekey" aria-hidden="true">
            <span>Darker = more of the {strip.unit}&apos;s days with a workout (the number)</span>
            {[0, 0.25, 0.5, 0.75, 1].map((f) => <i key={f} style={{ background: f ? `color-mix(in srgb, var(--accent) ${Math.round(12 + f * 83)}%, var(--surface))` : "var(--surface)" }} />)}
          </div>
        )}
      </SectionCard>

      <div className="kpis">
        <StatTile
          label={`Sessions · ${periodLabel}`}
          value={String(st.sess.length)}
          sub={st.series.length ? `${(st.sess.length / st.win.spanWeeks).toFixed(1)} per week` : undefined}
          delta={sessionDelta == null ? null : { text: `${sessionDelta > 0 ? "+" : ""}${sessionDelta} vs the ${st.win.weeks} weeks before`, dir: sessionDelta > 0 ? "up" : sessionDelta < 0 ? "down" : "flat", good: null }}
        />
        <StatTile label="Active days" value={String(activeDays)} sub={`of ${st.totalDays} days`} delta={st.streak >= 2 ? { text: `${st.streak} weeks in a row`, dir: "flat", good: true } : null} />
        <StatTile label="Variety" value={String(st.variety)} sub={st.variety === 1 ? "type of activity" : "types of activity"} delta={st.top ? { text: `${st.top.label} is ${st.top.pct}%`, dir: "flat", good: st.top.pct <= 50 ? true : null } : null} />
        <StatTile
          label="In the green zone"
          value={st.greenPct == null ? "-" : `${st.greenPct}%`}
          sub={st.greenPct == null ? "no pain logged on sessions" : `${st.greenN} of ${st.paintedN} sessions at 3/10 or less`}
          delta={st.avgPain == null ? null : { text: `avg ${st.avgPain.toFixed(1)}/10 during`, dir: "flat", good: st.avgPain <= 3 ? true : null }}
        />
      </div>


      <KpiVisuals
        activeDays={activeDays} totalDays={st.totalDays}
        perWeek={st.sess.length / st.win.spanWeeks} activePerWeek={activeDays / st.win.spanWeeks}
        groupRows={st.groupRows} pains={st.painSessions.map((x) => x.p)}
      />

      <div className="grid2">
        <SectionCard title={`Sessions per ${st.bucket}`} aside="by activity">
          <StackedBars series={st.series} bucket={st.bucket} currentStart={weekStart(today)} order={present} />
          <TypeLegend keys={present} />
          <p className="note m0">
            {st.variety} different {st.variety === 1 ? "activity" : "activities"} in this range{st.top ? `; ${st.top.label} is ${st.top.pct}% of your sessions` : ""}.
            {st.dormant.length > 0 && <> Not done in the last 4 weeks: {st.dormant.slice(0, 4).map((d) => `${d.label} (${d.days >= 56 ? `${Math.round(d.days / 7)} wk` : `${d.days} d`} ago)`).join(", ")}.</>}
          </p>
          <details>
            <summary className="meta">View as table</summary>
            <table className="tbl">
              <thead><tr><th align="left">{st.bucket === "week" ? "Week of" : "Month"}</th>{present.map((k) => <th key={k} align="right">{groupInfo(k).label}</th>)}</tr></thead>
              <tbody>{[...st.series].reverse().map((b) => <tr key={b.start}><td>{st.bucket === "week" ? md(b.start < st.win.start ? st.win.start : b.start) : new Date(b.start + "T12:00:00").toLocaleDateString(undefined, { month: "short", year: "numeric" })}</td>{present.map((k) => <td key={k} align="right">{b.counts[k] ?? 0}</td>)}</tr>)}</tbody>
            </table>
          </details>
        </SectionCard>
        <SectionCard title="By activity" aside={`${st.sess.length} sessions`}>
          {st.groupRows.length ? (
            <div className="typerows">
              {st.groupRows.map((g, i) => (
                <div key={g.key} className={`typerow${i && st.groupRows[i - 1].family !== g.family ? " famstart" : ""}`}>
                  <span className="tname"><span className="sw" style={{ background: g.color }} aria-hidden="true" />{g.label}</span>
                  <span className="ttrack" aria-hidden="true"><span className="tfill" style={{ width: `${Math.max(4, (g.count / Math.max(...st.groupRows.map((r) => r.count))) * 100)}%`, background: g.color }} /></span>
                  <span className="tmeta"><strong>{g.count}</strong> · {g.pct}%</span>
                  <span className="tsub">
                    {g.daysAgo == null ? "" : g.daysAgo === 0 ? "last: today" : `last: ${g.daysAgo >= 14 ? `${Math.round(g.daysAgo / 7)} wk` : `${g.daysAgo} d`} ago`}
                    {g.vert > 0 ? ` · ${g.vert.toLocaleString()} ft of vert` : ""}{g.miles >= 1 ? ` · ${Math.round(g.miles).toLocaleString()} mi` : ""}
                    {g.whats.length > 0 && <><br />{g.whats.slice(0, 6).map((w) => `${w.what} ${w.n}`).join(", ")}{g.whats.length > 6 ? `, +${g.whats.length - 6} more` : ""}</>}
                  </span>
                </div>
              ))}
            </div>
          ) : <span className="empty">Nothing logged in this range.</span>}
        </SectionCard>
      </div>

      <ActivityStats sess={st.sess} activities={data.activities} groups={["tour", "resort"]} period={periodLabel} />

      {st.sess.length > 0 && (
        <SectionCard title="Trends" aside={`per ${st.bucket} · lately = 2nd half of the range`}>
          <TrendTiles series={st.series} bucket={st.bucket} />
        </SectionCard>
      )}

      <SectionCard title="Activity calendar">
        <TypeHeatmap win={st.win} perDay={st.perDayGroups} names={dayNames} today={today} />
        <TypeLegend keys={present} />
      </SectionCard>

      <Flares data={data} win={st.win} today={today} />
      <FatigueStrip data={data} win={st.win} />

      {st.tours.length > 0 && (
        <SectionCard title="Tours" aside={`${st.tours.length} · ${st.vert.toLocaleString()} ft`}>
          <TourVert tours={st.tours} target={data.state.phase === "calm" ? null : nextTourTarget(data.log)} />
          <table className="tbl lg">
            <thead><tr><th align="left">Date</th><th align="right">Vert</th><th align="right">During</th><th align="right">Next AM</th></tr></thead>
            <tbody>
              {st.tours.map((t) => (
                <tr key={t.id}>
                  <td>{md(t.date)}</td>
                  <td align="right">{t.vert_ft ? `${t.vert_ft.toLocaleString()} ft` : "-"}</td>
                  <td align="right">{t.pain_during != null ? <PainChip p={t.pain_during} /> : "-"}</td>
                  <td align="right">{t.pain_next_am != null ? <PainChip p={t.pain_next_am} /> : "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </SectionCard>
      )}

      <SectionCard title="Recent log" aside={`last ${logDays} days`}>
        <RecentList
          log={inWin}
          limit={logDays}
          areas={data.areas}
          checks={data.checks}
          onLogDay={(d) => openLog({ whats: ["Rest"], rest: true, date: d })}
          editingId={editingId}
          setEditingId={setEditingId}
          onSave={(id, patch) => run(() => updateEntry(sb, id, patch), "Couldn't save that. Try again.", optEntry(id, patch)).then((ok) => ok && setEditingId(null))}
          workouts={data.workouts}
          onDelete={(id) => run(() => deleteEntry(sb, id), "Couldn't delete. Try again.", optEntryGone(id))}
        />
        <div className="loglimit">
          <button onClick={() => setLogDays((n) => n + 30)}>Show 30 more days</button>
          {logDays > 14 && <button className="link" onClick={() => setLogDays(14)}>Back to 14 days</button>}
        </div>
      </SectionCard>
    </div>
  );
}
