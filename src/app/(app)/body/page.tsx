"use client";
// Body: trends first (pain and fatigue charts for the range, how you've felt, when pain rises), notes and resolved areas,
// then the day-by-day numbers at the bottom.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/components/AppProvider";
import PainCard from "@/components/PainCard";
import FatigueCard from "@/components/FatigueCard";
import PainRises from "@/components/PainRises";
import { FeelHeatmap } from "@/components/charts/Charts";
import { ConfirmButton, PageHeader, PainChip, SectionCard } from "@/components/ui";
import { addPainArea, clearFatigue, savePainCheck, setAreaActive } from "@/lib/actions";
import { feelByDay } from "@/lib/bodyTrends";
import { checkOn, checksFor, primaryArea } from "@/lib/rules";
import { shortDate as fmt, weekday } from "@/lib/format";
import { optAreaActive, optFatigue, optPain } from "@/lib/optimistic";
import { BODY_RANGES, firstTrackedDay, windowFor, type RangeKey } from "@/lib/stats";
import { FEELS } from "@/lib/types";

const FEEL_CHIP = { Rough: "b", OK: "w", Good: "g", Great: "g" } as const;

export default function Body() {
  const { data, sb, uid, today, run } = useApp();
  const { areas, checks, log, checkins } = data;
  const [range, setRange] = useState<RangeKey>("4w");
  const [allDays, setAllDays] = useState(false);
  const win = useMemo(() => windowFor(range, today, firstTrackedDay(data)), [range, today, data]);
  const inWin = (d: string) => d >= win.start && d <= win.end;

  const active = areas.filter((a) => a.active);
  const resolved = areas.filter((a) => !a.active);
  const p = primaryArea(areas);
  const notes = log.filter((e) => e.notes && inWin(e.date)).slice(0, 6);
  const feel = useMemo(() => feelByDay(checkins, log), [checkins, log]);
  const feelCounts = FEELS.map((f) => ({ f, n: [...feel].filter(([d, v]) => v === f && inWin(d)).length })).filter((x) => x.n);

  // one row per day in the range that has any number: each area's pain, fatigue, feel
  const fat = new Map(checkins.filter((c) => c.fatigue != null).map((c) => [c.date, c.fatigue as number]));
  const rowDays = [...new Set([...checks.filter((c) => active.some((a) => a.id === c.area_id)).map((c) => c.date), ...fat.keys(), ...feel.keys()])]
    .filter(inWin).sort((a, b) => (a < b ? 1 : -1));
  const shownDays = allDays ? rowDays : rowDays.slice(0, 7);

  return (
    <div className="page">
      <PageHeader title="Body" coach={{ text: "I want to give you an update on how my body is doing." }} />
      <p className="note m0">Track what hurts, how tired you are, and how it&apos;s changing. The coach reads this when it suggests changes to your workouts.</p>
      <div className="seg self-start" role="group" aria-label="Time range">
        {BODY_RANGES.map((r) => <button key={r.key} aria-pressed={range === r.key} onClick={() => { setRange(r.key); setAllDays(false); }}>{r.label}</button>)}
      </div>

      <div className="two">
        <PainCard
          areas={areas}
          checks={checks}
          log={log}
          today={today}
          hint={null}
          from={win.start}
          onCheck={(areaId, pain) => run(() => savePainCheck(sb, uid, areaId, pain, today), undefined, optPain(areaId, today, pain))}
          onAdd={(name) => run(() => addPainArea(sb, uid, name))}
          onResolve={(areaId) => run(() => setAreaActive(sb, areaId, false), undefined, optAreaActive(areaId, false))}
        />
        <FatigueCard from={win.start} />
      </div>

      <div className="two">
        <SectionCard title="How you've felt" aside={feelCounts.length ? feelCounts.map((x) => `${x.f} ${x.n}`).join(" · ") : undefined}>
          {feelCounts.length
            ? <FeelHeatmap win={win} feel={feel} today={today} />
            : <span className="empty">Nothing in this range. Use the quick check-in on Today (or a session&apos;s feel) to build this up.</span>}
        </SectionCard>
        <PainRises data={data} start={win.start} end={win.end} />
      </div>

      <div className="two">
        <SectionCard title="Recent notes">
          {notes.length ? (
            <ul className="list">
              {notes.map((e) => <li key={e.id}><span><strong>{fmt(e.date)} · {e.what}</strong><br /><span className="meta">{e.notes}</span></span></li>)}
            </ul>
          ) : <span className="empty">Notes from your workouts in this range show up here.</span>}
        </SectionCard>
        <div className="stack">
          {resolved.length > 0 && (
            <SectionCard title="Resolved">
              <ul className="list">
                {resolved.map((a) => (
                  <li key={a.id}>
                    <span>{a.name}<br /><span className="meta">last check {checksFor(checks, a.id)[0] ? `${fmt(checksFor(checks, a.id)[0].date)}: ${checksFor(checks, a.id)[0].pain}/10` : "none"}</span></span>
                    <button className="link" onClick={() => run(() => setAreaActive(sb, a.id, true), undefined, optAreaActive(a.id, true))}>Track again</button>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
          {p && <span className="note">Primary area: {p.name} (drives the tour rules).</span>}
        </div>
      </div>

      <SectionCard title="Daily numbers" aside={rowDays.length ? `${rowDays.length} day${rowDays.length === 1 ? "" : "s"} in range` : undefined}>
        {rowDays.length ? (
          <>
            <table className="tbl">
              <thead><tr><th align="left">Day</th>{active.map((a) => <th key={a.id} align="left">{a.name}</th>)}<th align="left">Fatigue</th><th align="left">Felt</th></tr></thead>
              <tbody>
                {shownDays.map((d) => {
                  const f = feel.get(d), ft = fat.get(d);
                  return (
                    <tr key={d}>
                      <td className="nw"><Link href={d === today ? "/" : `/day/${d}`}>{weekday(d)} {fmt(d)}</Link></td>
                      {active.map((a) => { const c = checkOn(checks, a.id, d); return <td key={a.id}>{c ? <PainChip p={c.pain} /> : <span className="meta">-</span>}</td>; })}
                      <td className="nw">
                        {ft != null ? <>
                          <PainChip p={ft} />{" "}
                          <ConfirmButton className="link small" ariaLabel={`Clear fatigue for ${d}`} confirmLabel="Clear?" onConfirm={() => void run(() => clearFatigue(sb, uid, d), undefined, optFatigue(d, null))}>✕</ConfirmButton>
                        </> : <span className="meta">-</span>}
                      </td>
                      <td>{f ? <span className={`chip ${FEEL_CHIP[f]}`}>{f}</span> : <span className="meta">-</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rowDays.length > 7 && <button className="link self-start" onClick={() => setAllDays(!allDays)}>{allDays ? "Show the last 7 days" : `Show all ${rowDays.length} days`}</button>}
          </>
        ) : <span className="empty">No checks in this range.</span>}
        <span className="note small">Change a past day on its day page (Quick check-in), or tell the coach.</span>
      </SectionCard>
    </div>
  );
}
