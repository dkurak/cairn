"use client";
import { activityTotals, groupInfo, TILE_SETS, type GroupKey, type Sess } from "@/lib/stats";
import type { AppData } from "@/lib/types";
import { SectionCard } from "./ui";

/** History: one card per activity type that has a tile set (TILE_SETS in lib/stats.ts), for the sessions in the range. */
export function ActivityStats({ sess, activities, groups, period }: { sess: Sess[]; activities: AppData["activities"]; groups: GroupKey[]; period: string }) {
  const cards = groups.filter((g) => TILE_SETS[g]).map((g) => ({ g, t: activityTotals(g, sess, activities) })).filter((c) => c.t.sessions > 0);
  if (!cards.length) return null;
  return (
    <div className="grid2">
      {cards.map(({ g, t }) => (
        <SectionCard key={g} title={<><span className="sw" style={{ background: groupInfo(g).color }} aria-hidden="true" />{groupInfo(g).label}</>} aside={period}>
          <div className="statgrid">
            {TILE_SETS[g]!.cells(t).map((c) => (
              <div key={c.label} className="sg">
                <span className="meta">{c.label}</span>
                <strong>{c.value}</strong>
                {c.sub && <span className="meta">{c.sub}</span>}
              </div>
            ))}
          </div>
        </SectionCard>
      ))}
    </div>
  );
}
