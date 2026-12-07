"use client";
// Body page: fatigue 0-10 (0 fresh, 7-10 wiped). Today's number, the trend, the last two weeks, and a one-tap move
// for anyone who was tracking it as a pain area.
import { useApp } from "./AppProvider";
import { PainLine } from "./charts/Charts";
import { ConfirmButton, PainChip, PainPicker, SectionCard } from "./ui";
import { clearFatigue, moveAreaToFatigue, saveFatigue, setAreaActive } from "@/lib/actions";
import { fatigueArea, fatigueOn, fatigueSeries, tiredRun } from "@/lib/fatigue";
import { shortDate } from "@/lib/format";
import { optAreaActive, optFatigue } from "@/lib/optimistic";
import { checksFor } from "@/lib/rules";
import { FATIGUE_SCALE } from "@/lib/types";

export default function FatigueCard() {
  const { data, sb, uid, today, run, askCoach } = useApp();
  const series = fatigueSeries(data.checkins);
  const now = fatigueOn(data.checkins, today);
  const run3 = tiredRun(series);
  const old = fatigueArea(data.areas.filter((a) => a.active));
  const oldN = old ? checksFor(data.checks, old.id).length : 0;

  return (
    <SectionCard title="Fatigue" aside={now != null ? `${now}/10 today` : "not checked today"}>
      {old && (
        <div className="stack0">
          <span className="note">You&apos;ve been tracking &quot;{old.name}&quot; as a pain area ({oldN} day{oldN === 1 ? "" : "s"}). Fatigue has its own scale now.</span>
          <div className="row">
            <button className="primary" onClick={() => void run(() => moveAreaToFatigue(sb, data, old.id))}>Move to fatigue</button>
            <button onClick={() => void run(() => setAreaActive(sb, old.id, false), undefined, optAreaActive(old.id, false))}>Start fresh</button>
          </div>
          <span className="note small">Either way the old area stops showing as pain. Fix any day below, or tell the coach (&quot;Sat and Sun were 8, today&apos;s a 2&quot;).</span>
        </div>
      )}
      <PainPicker value={now} allowClear={false} label="Fatigue today, 0 fresh to 10 wiped" onChange={(v) => v != null && void run(() => saveFatigue(sb, uid, v, today), undefined, optFatigue(today, v))} />
      <span className="scale">{FATIGUE_SCALE}</span>
      {run3 >= 3 && <button className="link self-start" onClick={() => askCoach(`I've been tired ${run3} days in a row (fatigue 5+). What should I change?`)}>Tired {run3} days in a row - talk it through with the coach</button>}
      <PainLine points={series.map((p) => ({ date: p.date, p: p.fatigue }))} label="Fatigue" />
      {series.length > 0 && (
        <ul className="list">
          {series.slice(0, 14).map((p) => (
            <li key={p.date}>
              <span>{shortDate(p.date)}</span>
              <span className="row nowrap gap-6">
                <PainChip p={p.fatigue} />
                <ConfirmButton ariaLabel={`Clear fatigue for ${p.date}`} confirmLabel="Clear?" onConfirm={() => void run(() => clearFatigue(sb, uid, p.date), undefined, optFatigue(p.date, null))}>✕</ConfirmButton>
              </span>
            </li>
          ))}
        </ul>
      )}
      <span className="note small">Change a past day on its day page (Quick check-in), or tell the coach.</span>
    </SectionCard>
  );
}
