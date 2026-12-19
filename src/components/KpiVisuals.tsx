"use client";
// History: a second, visual KPI row (active days ring, sessions per week vs 7, variety split, pain split). Trial row: Dave picks what stays.
import type { GroupRow } from "@/lib/stats";

function Ring({ share, label }: { share: number; label: string }) {
  const r = 30, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 80 80" width="80" height="80" role="img" aria-label={label}>
      <circle cx="40" cy="40" r={r} fill="none" stroke="var(--line)" strokeWidth="10" />
      <circle cx="40" cy="40" r={r} fill="none" stroke="var(--accent)" strokeWidth="10" strokeDasharray={`${c * share} ${c}`} transform="rotate(-90 40 40)" strokeLinecap="butt" />
      <text x="40" y="45" textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--ink)">{Math.round(share * 100)}%</text>
    </svg>
  );
}

function SplitBar({ parts, label }: { parts: { key: string; n: number; color: string; name: string }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.n, 0) || 1;
  return (
    <div className="splitbar" role="img" aria-label={`${label}: ${parts.filter((p) => p.n).map((p) => `${p.name} ${p.n}`).join(", ")}`}>
      {parts.filter((p) => p.n).map((p) => <span key={p.key} style={{ width: `${(p.n / total) * 100}%`, background: p.color }} title={`${p.name}: ${p.n} (${Math.round((p.n / total) * 100)}%)`} />)}
    </div>
  );
}

function Key({ parts }: { parts: { key: string; n: number; color: string; name: string }[] }) {
  const total = parts.reduce((s, p) => s + p.n, 0) || 1;
  return (
    <ul className="legend vk">
      {parts.filter((p) => p.n).map((p) => <li key={p.key}><span className="sw" style={{ background: p.color }} aria-hidden="true" />{p.name} {Math.round((p.n / total) * 100)}%</li>)}
    </ul>
  );
}

export function KpiVisuals({ activeDays, totalDays, perWeek, activePerWeek, groupRows, pains }: {
  activeDays: number; totalDays: number; perWeek: number; activePerWeek: number; groupRows: GroupRow[]; pains: number[];
}) {
  const share = totalDays ? activeDays / totalDays : 0;
  const filled = Math.min(7, perWeek);
  const painParts = [
    { key: "0", name: "0", n: pains.filter((p) => p === 0).length, color: "var(--good)" },
    { key: "1", name: "1-3", n: pains.filter((p) => p >= 1 && p <= 3).length, color: "color-mix(in srgb, var(--good) 50%, var(--surface))" },
    { key: "4", name: "4-6", n: pains.filter((p) => p >= 4 && p <= 6).length, color: "var(--warn)" },
    { key: "7", name: "7-10", n: pains.filter((p) => p >= 7).length, color: "var(--bad)" },
  ];
  const groupParts = groupRows.map((g) => ({ key: g.key, name: g.label, n: g.count, color: g.color }));
  return (
    <div className="kpis">
      <div className="card stat">
        <span className="meta stat-label">Active vs rest days</span>
        <div className="vk-ring">
          <Ring share={share} label={`${activeDays} of ${totalDays} days active`} />
          <span className="meta stat-sub">{activeDays} active<br />{totalDays - activeDays} rest</span>
        </div>
      </div>
      <div className="card stat">
        <span className="meta stat-label">Sessions a week, out of 7</span>
        <div className="vk-week" role="img" aria-label={`${perWeek.toFixed(1)} sessions a week out of 7`}>
          {Array.from({ length: 7 }, (_, i) => <span key={i}><i style={{ width: `${Math.max(0, Math.min(1, filled - i)) * 100}%` }} /></span>)}
        </div>
        <span className="meta stat-sub"><strong>{perWeek.toFixed(1)}</strong> sessions · {activePerWeek.toFixed(1)} active days a week</span>
      </div>
      <div className="card stat">
        <span className="meta stat-label">Variety split</span>
        <SplitBar parts={groupParts} label="Sessions by activity" />
        <Key parts={groupParts.slice().sort((a, b) => b.n - a.n).slice(0, 4)} />
      </div>
      <div className="card stat">
        <span className="meta stat-label">Pain during sessions</span>
        {pains.length ? <><SplitBar parts={painParts} label="Pain during, by range" /><Key parts={painParts} /></> : <span className="meta stat-sub">no pain logged on sessions</span>}
      </div>
    </div>
  );
}
