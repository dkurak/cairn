"use client";
// The program at a glance: traffic-light gauges (how you're doing against the goal) and the whole plan as one tile
// per phase, each with its weeks as a Monday-Sunday grid. Stays on every program page; the week detail sits below it.
import ActivityIcon from "./ActivityIcon";
import Link from "next/link";
import { useApp } from "./AppProvider";
import { programHref } from "./Programs";
import { SectionCard, Tag } from "./ui";
import { overallHealth, phaseTiles, programGauges, type Cell, type WeekRow } from "@/lib/programDash";
import { dateRange, shortDate } from "@/lib/format";
import type { Program } from "@/lib/types";

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const hrefFor = (d: string | null, today: string) => (!d ? undefined : d === today ? "/" : `/day/${d}`);

function CellView({ c, today }: { c: Cell; today: string }) {
  const href = hrefFor(c.date, today);
  const cls = `wc ${c.state}${c.kind === "tour" ? " tour" : /resort/i.test(c.short) ? " ski" : ""}${c.goal ? " goal" : ""}`;
  const check = c.state === "done" && !c.goal;
  // icon (and the done check) on top, the short name under it
  const inner = c.state === "off" ? null : <>{(c.icon || check) && <span className="wci">{c.icon && <ActivityIcon kind={c.icon} />}{check && <span aria-hidden="true">✓</span>}</span>}<span>{c.short}</span></>;
  const label = c.state === "off" ? undefined : `${c.title}${c.state === "done" ? " (done)" : c.state === "missed" ? " (not logged)" : ""}`;
  return href && c.state !== "off" ? <Link href={href} className={cls} title={label}>{inner}</Link> : <span className={cls} title={label}>{inner}</span>;
}

function Row({ w, p }: { w: WeekRow; p: Program }) {
  const { today } = useApp();
  const none = w.cells.every((c) => c.state === "off");
  return (
    <div className={`wrow${w.isNow ? " now" : ""}`}>
      <Link href={programHref(p.id, w.week)} className="wlabel"><strong>Wk {w.week}</strong>{w.start && <span className="meta">{shortDate(w.start)}</span>}</Link>
      {none ? <span className="note wnone">Not planned yet</span> : w.cells.map((c, i) => <CellView key={i} c={c} today={today} />)}
    </div>
  );
}

export default function ProgramDashboard({ p }: { p: Program }) {
  const { data, today } = useApp();
  const isActive = p.status === "active";
  const phases = phaseTiles(data, p, today);
  if (!phases.length) return null;
  const gauges = isActive ? programGauges(data, p, today) : [];
  const health = isActive ? overallHealth(data, p, today) : null;

  return (
    <>
      {gauges.length > 0 && (
        <SectionCard title="Where you stand" aside={health && health.state !== "unknown" ? <Tag tone={health.tone}>{health.label}</Tag> : undefined}>
          <div className="gauges">
            {gauges.map((g) => (
              <div key={g.key} className={`gauge ${g.tone}`}>
                <span className="meta">{g.label}</span>
                <strong>{g.value}</strong>
                {g.detail && <span className="meta">{g.detail}</span>}
              </div>
            ))}
          </div>
          {health && health.reasons.length > 0 && <ul className="reasons small">{health.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>}
        </SectionCard>
      )}

      <SectionCard title="The plan" aside={<span className="legend-inline"><span className="wc done">✓ done</span><span className="wc missed">missed</span><span className="wc upcoming">planned</span></span>}>
        <div className="ptiles">
          {phases.map((ph) => (
            <section key={ph.index} className={`ptile2 ${ph.status}`} aria-label={ph.name}>
              <div className="ptile-head">
                <strong>{ph.name}</strong>
                <span className="row nowrap gap-6">
                  {ph.planned > 0 && ph.status !== "later" && <span className="meta">{ph.logged}/{ph.planned} sessions</span>}
                  <Tag>{ph.status === "now" ? "Now" : ph.status === "done" ? "Done" : ph.status === "next" ? "Next" : ph.startWeek === ph.endWeek ? `Week ${ph.startWeek}` : `Weeks ${ph.startWeek}-${ph.endWeek}`}</Tag>
                </span>
              </div>
              <span className="meta">{ph.startWeek === ph.endWeek ? `Week ${ph.startWeek}` : `Weeks ${ph.startWeek}-${ph.endWeek}`}{ph.startDate && ph.endDate ? ` · ${dateRange(ph.startDate, ph.endDate)}` : ""}</span>
              {ph.focus && <span>{ph.focus}</span>}
              {ph.outcome && <span className="note"><strong>Coming out:</strong> {ph.outcome}</span>}
              <div className="wgrid" role="table" aria-label={`${ph.name} weeks`}>
                <div className="wrow whead" aria-hidden="true"><span />{DAYS.map((d, i) => <span key={i} className="meta">{d}</span>)}</div>
                {ph.weeks.map((w) => <Row key={w.week} w={w} p={p} />)}
              </div>
            </section>
          ))}
        </div>
      </SectionCard>
    </>
  );
}
