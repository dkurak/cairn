// Read what we need out of a Garmin *activity* .fit file (a finished session from the watch), in the browser or Node:
// the session totals and, when you followed a structured workout, its name. Port of scripts/garmin_sessions.py,
// plus the workout message. Tolerant: unknown fields and odd strings are skipped, not fatal.

const FIT_EPOCH = 631065600; // 1989-12-31T00:00:00Z
const MSG_SESSION = 18;
const MSG_WORKOUT = 26;
const MSG_LAP = 19;
const MSG_SPLIT = 312; // newer watches: one split per ski run / lift ride
const MSG_SPLIT_SUMMARY = 313;
const SKI_RUN_SPLIT = 29;
const ALPINE_SKIING = 13, BACKCOUNTRY = 37;

// session fields we keep (field number -> name), with their scale
const SESSION_FIELDS: Record<number, string> = { 2: "start", 5: "sport", 6: "sub_sport", 7: "elapsed", 8: "timer", 9: "distance", 11: "calories", 16: "avg_hr", 17: "max_hr", 22: "ascent", 23: "descent", 15: "max_speed", 110: "profile", 125: "emax_speed" };
const SCALE: Record<string, number> = { timer: 1000, elapsed: 1000, distance: 100, max_speed: 1000, emax_speed: 1000 };
// the bits of laps and splits we read for resort ski days (field number -> name, scale)
const LAP_FIELDS: Record<number, [string, number]> = { 21: ["ascent", 1], 22: ["descent", 1] };
const SPLIT_FIELDS: Record<number, [string, number]> = { 0: ["type", 1], 14: ["descent", 1], 25: ["max_speed", 1000] };
const SPLIT_SUMMARY_FIELDS: Record<number, [string, number]> = { 0: ["type", 1], 3: ["count", 1], 7: ["max_speed", 1000], 9: ["descent", 1] };

// base type -> [reader, size, invalid value]
type Kind = "u8" | "s8" | "u16" | "s16" | "u32" | "s32" | "f32" | "f64" | "str" | "u64";
const BASE: Record<number, [Kind, number, number | null]> = {
  0x00: ["u8", 1, 0xff], 0x01: ["s8", 1, 0x7f], 0x02: ["u8", 1, 0xff], 0x83: ["s16", 2, 0x7fff], 0x84: ["u16", 2, 0xffff],
  0x85: ["s32", 4, 0x7fffffff], 0x86: ["u32", 4, 0xffffffff], 0x07: ["str", 1, null], 0x88: ["f32", 4, null], 0x89: ["f64", 8, null],
  0x0a: ["u8", 1, 0], 0x8b: ["u16", 2, 0], 0x8c: ["u32", 4, 0], 0x0d: ["u8", 1, 0xff], 0x8e: ["u64", 8, null], 0x8f: ["u64", 8, null], 0x90: ["u64", 8, null],
};

export type WatchActivity = {
  /** the file name without .fit (watch files are named by local start time, e.g. 2026-11-28-08-38-14) */
  id: string;
  /** local day the activity started */
  date: string | null;
  startedAt: string | null; // UTC ISO
  sport: number | null;
  subSport: number | null;
  /** the watch's activity profile: Strength, Ski, Backcountry Ski, Run, Hike ... */
  profile: string | null;
  /** the structured workout you followed, if any (e.g. "TRV2 Rings") */
  workout: string | null;
  seconds: number | null; // moving/timer time
  meters: number | null;
  ascentM: number | null;
  descentM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  calories: number | null;
  /** fastest speed, m/s */
  maxSpeed: number | null;
  /** ski runs on a resort day (the watch's auto-run splits, or its downhill laps on older watches); null when not a resort day */
  runs: number | null;
};

type Def = { little: boolean; global: number; fields: [number, number, number][]; size: number };

const decoder = new TextDecoder("utf-8", { fatal: false });

function readValue(view: DataView, off: number, size: number, bt: number, little: boolean): number | string | null {
  const base = BASE[bt] ?? BASE[bt & 0x1f];
  if (!base) return null;
  const [kind, width, invalid] = base;
  if (kind === "str") {
    const bytes = new Uint8Array(view.buffer, view.byteOffset + off, size);
    const end = bytes.indexOf(0);
    const s = decoder.decode(end >= 0 ? bytes.subarray(0, end) : bytes).trim();
    return s || null;
  }
  if (size !== width) return null; // arrays: not needed here
  let v: number;
  switch (kind) {
    case "u8": v = view.getUint8(off); break;
    case "s8": v = view.getInt8(off); break;
    case "u16": v = view.getUint16(off, little); break;
    case "s16": v = view.getInt16(off, little); break;
    case "u32": v = view.getUint32(off, little); break;
    case "s32": v = view.getInt32(off, little); break;
    case "f32": v = view.getFloat32(off, little); break;
    case "f64": v = view.getFloat64(off, little); break;
    default: return null;
  }
  return invalid != null && v === invalid ? null : v;
}

/** Local day from a watch file name (2026-11-28-08-38-14), else from the UTC start in this device's time zone. */
function localDay(stem: string, startUtc: string | null) {
  const m = /^(\d{4})-(\d{2})-(\d{2})-\d{2}-\d{2}-\d{2}/.exec(stem);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  if (!startUtc) return null;
  const d = new Date(startUtc);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

/** All sessions in one activity file (usually one). Throws only on a file that isn't FIT at all. */
export function readActivityFit(bytes: Uint8Array, fileName: string): WatchActivity[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = view.getUint8(0);
  if (bytes.length < 14 || String.fromCharCode(...bytes.subarray(8, 12)) !== ".FIT") throw new Error("not a .fit file");
  const end = headerSize + view.getUint32(4, true);
  const defs = new Map<number, Def>();
  const sessions: Record<string, number | string>[] = [];
  const laps: Record<string, number>[] = [], splits: Record<string, number>[] = [], summaries: Record<string, number>[] = [];
  const WANT: Record<number, Record<number, [string, number]>> = { [MSG_LAP]: LAP_FIELDS, [MSG_SPLIT]: SPLIT_FIELDS, [MSG_SPLIT_SUMMARY]: SPLIT_SUMMARY_FIELDS };
  const into: Record<number, Record<string, number>[]> = { [MSG_LAP]: laps, [MSG_SPLIT]: splits, [MSG_SPLIT_SUMMARY]: summaries };
  let workout: string | null = null;
  let pos = headerSize;
  while (pos < Math.min(end, bytes.length)) {
    const h = view.getUint8(pos++);
    if (h & 0x80) { // compressed-timestamp data message
      const d = defs.get((h >> 5) & 0x03);
      if (!d) break;
      pos += d.size;
      continue;
    }
    const local = h & 0x0f;
    if (h & 0x40) { // definition
      pos += 1; // reserved
      const little = view.getUint8(pos++) === 0;
      const global = view.getUint16(pos, little); pos += 2;
      const n = view.getUint8(pos++);
      const fields: [number, number, number][] = [];
      for (let i = 0; i < n; i++, pos += 3) fields.push([view.getUint8(pos), view.getUint8(pos + 1), view.getUint8(pos + 2)]);
      let dev = 0;
      if (h & 0x20) { const m = view.getUint8(pos++); for (let i = 0; i < m; i++, pos += 3) dev += view.getUint8(pos + 1); }
      defs.set(local, { little, global, fields, size: fields.reduce((a, f) => a + f[1], 0) + dev });
      continue;
    }
    const d = defs.get(local);
    if (!d) break;
    const start = pos;
    pos += d.size;
    const want = WANT[d.global];
    if (want) {
      const row: Record<string, number> = {};
      let o = start;
      for (const [num, size, bt] of d.fields) {
        const at = o; o += size;
        const f = want[num];
        if (!f) continue;
        const v = readValue(view, at, size, bt, d.little);
        if (typeof v === "number") row[f[0]] = v / f[1];
      }
      into[d.global].push(row);
      continue;
    }
    if (d.global !== MSG_SESSION && d.global !== MSG_WORKOUT) continue;
    let o = start;
    const row: Record<string, number | string> = {};
    for (const [num, size, bt] of d.fields) {
      const at = o; o += size;
      if (d.global === MSG_WORKOUT) {
        if (num === 8) { const v = readValue(view, at, size, bt, d.little); if (typeof v === "string") workout = v; }
        continue;
      }
      const name = SESSION_FIELDS[num];
      if (!name) continue;
      const v = readValue(view, at, size, bt, d.little);
      if (v == null) continue;
      row[name] = typeof v === "number" && SCALE[name] ? v / SCALE[name] : v;
    }
    if (d.global === MSG_SESSION) sessions.push(row);
  }
  const stem = fileName.replace(/\.fit$/i, "");
  const ski = skiDay(laps, splits, summaries);
  return sessions.map((s, i) => {
    const startedAt = typeof s.start === "number" ? new Date((s.start + FIT_EPOCH) * 1000).toISOString() : null;
    const num = (k: string) => (typeof s[k] === "number" ? (s[k] as number) : null);
    return {
      id: i === 0 ? stem : `${stem}#${i}`, date: localDay(stem, startedAt), startedAt,
      sport: num("sport"), subSport: num("sub_sport"), profile: typeof s.profile === "string" ? s.profile : null, workout,
      seconds: num("timer") ?? num("elapsed"), meters: num("distance"), ascentM: num("ascent"), descentM: num("descent"),
      avgHr: num("avg_hr"), maxHr: num("max_hr"), calories: num("calories"),
      maxSpeed: num("emax_speed") ?? num("max_speed") ?? (i === 0 ? ski.maxSpeed : null),
      runs: i === 0 && isResort(num("sport"), num("sub_sport"), s.profile) ? ski.runs : null,
    };
  });
}

const isResort = (sport: number | null, subSport: number | null, profile: unknown) =>
  sport === ALPINE_SKIING && subSport !== BACKCOUNTRY && !/backcountry|tour/i.test(String(profile ?? ""));

/** Runs (and their top speed) on a resort day: the split summary, else the run splits, else the laps that go downhill. */
function skiDay(laps: Record<string, number>[], splits: Record<string, number>[], summaries: Record<string, number>[]) {
  const sum = summaries.find((x) => x.type === SKI_RUN_SPLIT);
  if (sum?.count != null) return { runs: sum.count, maxSpeed: sum.max_speed ?? null };
  const runs = splits.filter((x) => x.type === SKI_RUN_SPLIT);
  if (runs.length) return { runs: runs.length, maxSpeed: Math.max(0, ...runs.map((x) => x.max_speed ?? 0)) || null };
  // older watches: auto-run makes one lap per run and one per lift
  const down = laps.filter((x) => (x.descent ?? 0) >= 30 && (x.descent ?? 0) > 2 * (x.ascent ?? 0));
  return { runs: down.length || null, maxSpeed: null };
}
