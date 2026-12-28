"use client";
// Body: what happens around a pain rise. For each tracked area: what came before the rises (vs ordinary days), how long
// until it eases 1 and 2 notches, and the rises themselves. Numbers from painRises in lib/bodyTrends.ts.
import Link from "next/link";
import { useMemo } from "react";
import type { AppData, PainArea } from "@/lib/types";
import { LEAD_DAYS, painRises, RISE_BY } from "@/lib/bodyTrends";
import { shortDate as md } from "@/lib/format";
import { PainChip, SectionCard } from "./ui";
import { StatTile } from "./charts/Charts";

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

function AreaRises({ area, data, start, end }: { area: PainArea; data: AppData; start: string; end: string }) {
  const s = useMemo(() => painRises(area, data, start, end), [area, data, start, end]);
  if (!s.rises.length) return (
    <div className="stack0">
      <strong>{area.name}</strong>
      <span className="empty">{s.checkDays < 3 ? "Not enough checks in this range yet." : `No rises in this range (${days(s.checkDays)} checked). Nice.`}</span>
    </div>
  );
  const standouts = s.before.filter((b) => b.risePct >= 50 && b.risePct - b.basePct >= 15);
  return (
    <div className="stack">
      <strong>{area.name}</strong>
      <div className="kpis k3">
        <StatTile label="Rises" value={String(s.rises.length)} sub={`in ${days(s.checkDays)} checked`} />
        <StatTile label="Ease 1 notch" value={s.avgDown1 == null ? "-" : `${s.avgDown1} d`} sub="avg from the peak" />
        <StatTile label="Ease 2 notches" value={s.avgDown2 == null ? "-" : `${s.avgDown2} d`} sub="avg from the peak" />
      </div>
      {s.stillUp > 0 && <span className="note small">{s.stillUp === 1 ? "The latest rise hasn't" : `${s.stillUp} rises haven't`} come down yet.</span>}
      <span className="note">
        <strong>Before a rise: </strong>
        {standouts.length
          ? standouts.map((b) => `${b.label} before ${b.inRises} of ${s.rises.length} (vs ${b.basePct}% of ordinary days)`).join("; ")
          : s.before.length ? `nothing stands out - ${s.before.slice(0, 2).map((b) => `${b.label} before ${b.inRises} of ${s.rises.length} (vs ${b.basePct}% of ordinary days)`).join(", ")}` : "no sessions in the lead-up"}
        {s.bigTour ? `. Biggest tour before one: ${s.bigTour.toLocaleString()} ft` : ""}
        {s.fatigueBefore != null && s.fatigueBase != null ? `. Fatigue ${s.fatigueBefore} before rises vs ${s.fatigueBase} average` : ""}.
      </span>
      <table className="tbl">
        <thead><tr><th align="left">Rise</th><th align="left">Pain</th><th align="left">Before (2 days + that day)</th><th align="right">Eased</th></tr></thead>
        <tbody>
          {[...s.rises].reverse().slice(0, 8).map((r) => (
            <tr key={r.date}>
              <td className="nw"><Link href={`/day/${r.date}`}>{md(r.date)}</Link></td>
              <td className="nw">{r.from} → <PainChip p={r.peak} /></td>
              <td>{r.lead.length ? r.lead.map((x) => x.what + (x.vert ? ` ${x.vert.toLocaleString()} ft` : "")).join(", ") : "rest"}{r.fatigue != null && r.fatigue >= 5 ? ` · tired ${r.fatigue}` : ""}</td>
              <td align="right" className="nw">{r.down1 == null ? "not yet" : r.down2 == null ? `-1 in ${days(r.down1)}` : `-1 in ${r.down1}d, -2 in ${r.down2}d`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function PainRises({ data, start, end }: { data: AppData; start: string; end: string }) {
  const areas = data.areas.filter((a) => a.active);
  if (!areas.length) return null;
  return (
    <SectionCard title="When pain rises" aside={`up ${RISE_BY}+ or into 4+ · looks ${LEAD_DAYS} days back`}>
      {areas.map((a) => <AreaRises key={a.id} area={a} data={data} start={start} end={end} />)}
      <span className="note small">Ordinary days = every checked day in the range, same look-back. A guide, not a diagnosis.</span>
    </SectionCard>
  );
}
