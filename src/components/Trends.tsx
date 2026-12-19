"use client";
// History trends: small multiples per week/month (sessions, time, tour vert, miles) and the tour vert progression.
import { useTip, TipBubble } from "./charts/Tip";
import { painClass } from "@/lib/rules";
import { parseISO as parse, shortDate as md } from "@/lib/format";
import { trendOf, type Bucket } from "@/lib/stats";
import type { LogEntry } from "@/lib/types";

const hrs = (m: number) => (m >= 60 ? `${(m / 60).toFixed(m >= 600 ? 0 : 1)} h` : `${Math.round(m)} min`);
const n0 = (v: number) => Math.round(v).toLocaleString("en-US");

function MiniBars({ values, labels, fmt, label }: { values: number[]; labels: string[]; fmt: (v: number) => string; label: string }) {
  const { ref, tip, show, hide } = useTip();
  const W = 240, H = 52, gap = 2;
  const max = Math.max(...values, 0) || 1;
  const bw = W / values.length;
  const mean = values.slice(0, -1).reduce((s, v) => s + v, 0) / Math.max(1, values.length - 1);
  const y = (v: number) => H - 2 - (v / max) * (H - 6);
  return (
    <div ref={ref} className="rel">
      <svg className="viz" viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label={`${label}: ${values.map((v, i) => `${labels[i]} ${fmt(v)}`).join(", ")}`}>
        {values.map((v, i) => (
          <rect key={i} x={i * bw + gap / 2} y={y(v)} width={Math.max(1, bw - gap)} height={Math.max(v ? 2 : 0, H - 2 - y(v))} rx="1.5"
            fill={i === values.length - 1 ? "var(--accent)" : "var(--muted)"} opacity={i === values.length - 1 ? 1 : 0.45}
            onMouseEnter={(e) => show(e, `${labels[i]}: ${fmt(v)}`)} onMouseLeave={hide} onClick={(e) => show(e, `${labels[i]}: ${fmt(v)}`)} />
        ))}
        {values.length > 2 && <line x1="0" x2={W} y1={y(mean)} y2={y(mean)} stroke="var(--ink)" strokeWidth="1" strokeDasharray="3 3" opacity=".5" vectorEffect="non-scaling-stroke" />}
      </svg>
      <TipBubble tip={tip} />
    </div>
  );
}

export function TrendTiles({ series, bucket }: { series: Bucket[]; bucket: "week" | "month" }) {
  if (series.length < 2) return <span className="empty">A couple of {bucket}s in and the trends show up here.</span>;
  const per = bucket === "week" ? "wk" : "mo";
  const labels = series.map((b) => (bucket === "week" ? `Week of ${md(b.start)}` : parse(b.start).toLocaleDateString(undefined, { month: "short", year: "numeric" })));
  const timed = series.reduce((s, b) => s + b.timed, 0), total = series.reduce((s, b) => s + b.total, 0);
  const metrics = [
    { key: "sess", label: "Sessions", values: series.map((b) => b.total), fmt: (v: number) => n0(v), note: "" },
    { key: "time", label: "Time", values: series.map((b) => b.mins), fmt: hrs, note: timed < total ? `${timed} of ${total} sessions have a time` : "" },
    { key: "vert", label: "Tour vert", values: series.map((b) => b.vert), fmt: (v: number) => `${n0(v)} ft`, note: "" },
    { key: "miles", label: "Miles", values: series.map((b) => b.miles), fmt: (v: number) => `${n0(v)} mi`, note: "" },
  ].filter((m) => m.key === "sess" || m.values.some((v) => v > 0));
  return (
    <div className="trends">
      {metrics.map((m) => {
        const sum = m.values.reduce((s, v) => s + v, 0);
        const t = trendOf(m.values);
        const avg = sum / series.length;
        return (
          <div key={m.key} className="trend">
            <span className="meta stat-label">{m.label}</span>
            <span className="trend-row"><strong>{m.fmt(sum)}</strong><span className="meta">avg {m.fmt(avg)}/{per}</span></span>
            <MiniBars values={m.values} labels={labels} fmt={m.fmt} label={m.label} />
            <span className="stat-delta">
              {t ? <><span aria-hidden="true">{t.dir === "up" ? "▲" : t.dir === "down" ? "▼" : "■"} </span>{t.fromZero ? "new lately" : t.dir === "flat" ? "steady lately" : `${t.pct > 0 ? "+" : ""}${t.pct}% lately vs earlier`}</> : <span className="meta">not enough {bucket}s for a trend</span>}
            </span>
            {m.note && <span className="meta small">{m.note}</span>}
          </div>
        );
      })}
    </div>
  );
}

const painFill = (p: number | null) => (p == null ? "var(--muted)" : painClass(p) === "g" ? "var(--good)" : painClass(p) === "w" ? "var(--warn)" : "var(--bad)");

/** Each tour's vert in order (colour = pain during, dot = next morning), with the next tour's target from the green-light rules. */
export function TourVert({ tours, target }: { tours: LogEntry[]; target: { lo: number; hi: number; tone: "good" | "warn" | "bad" } | null }) {
  const { ref, tip, show, hide } = useTip();
  const list = [...tours].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-24);
  if (!list.length) return null;
  const W = 560, H = 190, L = 44, R = 8, T = 18, B = 34;
  const slots = list.length + (target ? 1 : 0);
  const slot = (W - L - R) / slots;
  const bw = Math.max(8, Math.min(36, slot - 6));
  const maxV = Math.max(...list.map((t) => t.vert_ft ?? 0), target?.hi ?? 0, 500);
  const top = Math.ceil((maxV * 1.1) / 500) * 500;
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const every = Math.ceil(list.length / 8);
  const tipOf = (t: LogEntry) => `${md(t.date)}: ${t.vert_ft ? `${n0(t.vert_ft)} ft` : "no vert"} · during ${t.pain_during ?? "-"}/10 · next AM ${t.pain_next_am ?? "-"}/10`;
  const tx = L + list.length * slot + (slot - bw) / 2;
  return (
    <div ref={ref} className="rel">
      <svg className="viz" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Tour vert over the last ${list.length} tours${target ? `, next target ${n0(target.lo)}-${n0(target.hi)} ft` : ""}`}>
        {[0, top / 2, top].map((v) => (
          <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth="1" /><text x={L - 6} y={y(v) + 4} textAnchor="end">{v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : v}</text></g>
        ))}
        {list.map((t, i) => {
          const x = L + i * slot + (slot - bw) / 2;
          const v = t.vert_ft ?? 0;
          return (
            <g key={t.id} onMouseEnter={(e) => show(e, tipOf(t))} onMouseLeave={hide} onClick={(e) => show(e, tipOf(t))}>
              <rect x={L + i * slot} y={T} width={slot} height={H - T - B} fill="transparent" tabIndex={0} aria-label={tipOf(t)} />
              <rect x={x} y={y(v)} width={bw} height={Math.max(1, y(0) - y(v))} rx="2" fill={painFill(t.pain_during)} />
              {t.pain_next_am != null && <circle cx={x + bw / 2} cy={H - B + 8} r="3.5" fill={painFill(t.pain_next_am === 0 ? 0 : Math.max(4, t.pain_next_am))} />}
              {i % every === 0 && <text x={x + bw / 2} y={H - 6} textAnchor="middle">{md(t.date)}</text>}
            </g>
          );
        })}
        {target && (
          <g onMouseEnter={(e) => show(e, `Next tour: ${target.lo === target.hi ? `hold at ${n0(target.lo)}` : `${n0(target.lo)}-${n0(target.hi)}`} ft`)} onMouseLeave={hide}>
            <rect x={tx} y={y(target.hi)} width={bw} height={Math.max(2, y(0) - y(target.hi))} rx="2" fill="none" stroke={painFill(target.tone === "good" ? 0 : target.tone === "warn" ? 5 : 8)} strokeWidth="1.5" strokeDasharray="4 3" />
            <rect x={tx} y={y(target.hi)} width={bw} height={Math.max(3, y(target.lo) - y(target.hi))} rx="2" fill={painFill(target.tone === "good" ? 0 : target.tone === "warn" ? 5 : 8)} opacity=".35" />
            <text x={tx + bw / 2} y={H - 6} textAnchor="middle" className="t-strong">Next</text>
          </g>
        )}
      </svg>
      <TipBubble tip={tip} />
      <p className="meta small m0">Bar = vert, coloured by pain during. Dot = next morning (green = 0). Dashed = next tour from the green-light rules.</p>
    </div>
  );
}
