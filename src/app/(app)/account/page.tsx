"use client";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { IntroCard, SetsCard } from "@/components/AboutYou";
import People from "@/components/People";
import { UsageCard } from "@/components/Usage";
import { ConfirmButton, PageHeader, SectionCard } from "@/components/ui";
import { setGoals } from "@/lib/actions";
import { shortDate } from "@/lib/format";
import { ageOn, heightLabel, latestWeight, toTarget } from "@/lib/profile";
import { deviceTz } from "@/lib/rules";

const MISSING = "Saving these needs a database update (migration 0013) first.";

export default function Account() {
  const { sb, uid, data, today, run, setStatus } = useApp();
  const p = data.profile;
  const [email, setEmail] = useState("");
  const [providers, setProviders] = useState<string[]>([]);
  useEffect(() => { sb.auth.getUser().then(({ data: d }) => { setEmail(d.user?.email ?? ""); setProviders((d.user?.identities ?? []).map((i) => i.provider)); }); }, [sb]);

  // ----- about you -----
  const [name, setName] = useState(p.display_name);
  const [birth, setBirth] = useState(p.birth_date ?? "");
  const [ft, setFt] = useState(p.height_in ? String(Math.floor(p.height_in / 12)) : "");
  const [inch, setInch] = useState(p.height_in ? String(Math.round(p.height_in % 12)) : "");
  const [interests, setInterests] = useState(p.interests ?? "");
  const [goals, setGoalsText] = useState(p.goals ?? "");
  const [saved, setSaved] = useState("");
  // time zone: "" = use this device's
  const [zone, setZone] = useState(p.time_zone ?? "");
  const [device, setDevice] = useState("");
  useEffect(() => setDevice(deviceTz()), []); // the browser's, not the server's
  const zones = useMemo(() => { try { return Intl.supportedValuesOf("timeZone"); } catch { return []; } }, []);
  const age = ageOn(birth || null, today);

  async function saveAbout(e: React.FormEvent) {
    e.preventDefault();
    setSaved("");
    const height = ft || inch ? Number(ft || 0) * 12 + Number(inch || 0) : null;
    const ok = await run(async () => {
      const { error } = await sb.from("profiles").update({ display_name: name.trim() || p.display_name, birth_date: birth || null, height_in: height, interests: interests.trim() }).eq("id", uid);
      if (error) throw new Error(/birth_date|height_in|interests/.test(error.message) ? MISSING : error.message);
      if (goals.trim() !== (p.goals ?? "").trim()) await setGoals(sb, uid, goals);
      if ((zone || null) !== (p.time_zone ?? null)) {
        const { error: zErr } = await sb.from("profiles").update({ time_zone: zone || null }).eq("id", uid);
        if (zErr) throw new Error(/time_zone/.test(zErr.message) ? "Saving the time zone needs a database update (migration 0018) first." : zErr.message);
      }
    }, "Couldn't save that. Try again.");
    if (ok) setSaved("Saved.");
  }

  // ----- weight -----
  const weights = data.weights;
  const latest = latestWeight(weights);
  const [wt, setWt] = useState("");
  const [wdate, setWdate] = useState(today);
  const [target, setTarget] = useState(p.target_weight_lb ? String(p.target_weight_lb) : "");
  async function logWeight(e: React.FormEvent) {
    e.preventDefault();
    const w = Number(wt);
    const t = Number(target);
    await run(async () => {
      if (w > 0) {
        const { error } = await sb.from("weight_log").upsert({ user_id: uid, date: wdate || today, weight_lb: Math.round(w * 10) / 10 }, { onConflict: "user_id,date" });
        if (error) throw new Error(MISSING);
      }
      if (t > 0 && t !== p.target_weight_lb) {
        const { error } = await sb.from("profiles").update({ target_weight_lb: t }).eq("id", uid);
        if (error) throw new Error(MISSING);
      }
    }, MISSING);
    setWt("");
  }

  // ----- security -----
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (pw.length < 8) return setMsg({ ok: false, text: "Use at least 8 characters." });
    if (pw !== pw2) return setMsg({ ok: false, text: "Those two passwords don't match." });
    setBusy(true);
    const { error } = await sb.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setPw(""); setPw2("");
    setMsg({ ok: true, text: "Password saved. You can sign in with email + password on any device." });
  }

  return (
    <div className="page">
      <PageHeader title="Profile" coach={{ text: "I'd like to update what you know about me: " }} />

      <SectionCard title="About you" onSubmit={saveAbout}>
        <span className="note">The coach uses this to fit workouts to you. Only you can see it.</span>
        <label htmlFor="nm">Name</label>
        <input id="nm" className="textinput" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
        <label htmlFor="bd">Birthday{age != null ? ` · age ${age}` : ""}</label>
        <input id="bd" className="textinput" type="date" value={birth} max={today} onChange={(e) => setBirth(e.target.value)} autoComplete="bday" />
        <label>Height</label>
        <div className="row nowrap gap-6">
          <input className="textinput short" inputMode="numeric" aria-label="Feet" value={ft} onChange={(e) => setFt(e.target.value.replace(/\D/g, ""))} placeholder="ft" />
          <input className="textinput short" inputMode="numeric" aria-label="Inches" value={inch} onChange={(e) => setInch(e.target.value.replace(/\D/g, ""))} placeholder="in" />
        </div>
        <label htmlFor="int">What you like to do</label>
        <textarea id="int" className="textinput" rows={2} value={interests} onChange={(e) => setInterests(e.target.value)} placeholder="Backcountry skiing, surfing, running, strength..." />
        <label htmlFor="tz">Time zone</label>
        <select id="tz" className="textinput" value={zone} onChange={(e) => setZone(e.target.value)}>
          <option value="">This device{device ? ` (${device.replace(/_/g, " ")})` : ""}</option>
          {(zones.includes(zone) || !zone ? zones : [zone, ...zones]).map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
        </select>
        <span className="note">Sets when your day starts and ends, for the log, the plan and the coach.</span>
        <label htmlFor="gl">Goals</label>
        <textarea id="gl" className="textinput" rows={3} value={goals} onChange={(e) => setGoalsText(e.target.value)} placeholder="What you're training for, how many days a week, anything to work around" />
        <div className="row">
          <button className="primary">Save</button>
          {saved && <span className="note" role="status">{saved}</span>}
        </div>
      </SectionCard>

      <IntroCard />
      <SetsCard />

      <SectionCard title="Weight" aside={latest ? `${latest.weight_lb} lb · ${shortDate(latest.date)}` : undefined}>
        <div className="weightline">
          {latest ? <strong>{latest.weight_lb} lb</strong> : <span className="empty">No weight logged yet.</span>}
          {p.target_weight_lb ? <span className="meta">target {p.target_weight_lb} lb{latest ? ` · ${toTarget(latest.weight_lb, p.target_weight_lb)}` : ""}</span> : null}
          {p.height_in ? <span className="meta">{heightLabel(p.height_in)}</span> : null}
        </div>
        <WeightSpark weights={weights} target={p.target_weight_lb ?? null} />
        <form className="row nowrap gap-6 wrapsm" onSubmit={logWeight}>
          <input className="textinput short" inputMode="decimal" aria-label="Weight in pounds" value={wt} onChange={(e) => setWt(e.target.value.replace(/[^\d.]/g, ""))} placeholder="lb" />
          <input className="textinput" type="date" aria-label="Date" value={wdate} max={today} onChange={(e) => setWdate(e.target.value)} />
          <input className="textinput short" inputMode="decimal" aria-label="Target weight in pounds" value={target} onChange={(e) => setTarget(e.target.value.replace(/[^\d.]/g, ""))} placeholder="target" />
          <button disabled={!wt && target === (p.target_weight_lb ? String(p.target_weight_lb) : "")}>Save</button>
        </form>
        {weights.length > 0 && (
          <ul className="list weightlist">
            {weights.slice(0, 8).map((w) => (
              <li key={w.id}><span>{shortDate(w.date)}</span><strong>{w.weight_lb} lb</strong>
                <ConfirmButton ariaLabel={`Delete the ${w.date} weight`} confirmLabel="Delete?" onConfirm={() => void run(async () => { const { error } = await sb.from("weight_log").delete().eq("id", w.id); if (error) throw error; })}>✕</ConfirmButton>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Sign-in and security">
        <span>{email}{providers.length ? ` · ${providers.map((x) => (x === "email" ? "email" : x)).join(", ")}` : ""}</span>
        <div className="row">
          <button onClick={async () => { await sb.auth.signOut(); location.href = "/welcome"; }}>Sign out</button>
        </div>
        <form className="stack" onSubmit={savePassword}>
          <strong>{providers.includes("email") ? "Change password" : "Set a password"}</strong>
          <span className="note">So you can sign in on your phone without waiting for an email.</span>
          <input type="text" autoComplete="username" value={email} readOnly hidden aria-hidden="true" />
          <label htmlFor="pw1">New password</label>
          <input id="pw1" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="textinput" />
          <label htmlFor="pw2">Again</label>
          <input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className="textinput" />
          <div className="row"><button className="primary" disabled={busy}>Save password</button></div>
          {msg && <span className={msg.ok ? "note" : "status"} role="status">{msg.text}</span>}
        </form>
      </SectionCard>

      <UsageCard />

      {p.role === "admin" && <People />}
    </div>
  );
}

/** Weight over time: a thin line with the target as a dashed rule. */
function WeightSpark({ weights, target }: { weights: { date: string; weight_lb: number }[]; target: number | null }) {
  const pts = useMemo(() => [...weights].reverse().slice(-60), [weights]);
  if (pts.length < 2) return null;
  const W = 600, H = 90, pad = 8;
  const vals = pts.map((x) => x.weight_lb).concat(target ? [target] : []);
  const lo = Math.min(...vals) - 2, hi = Math.max(...vals) + 2;
  const t0 = +new Date(pts[0].date), t1 = +new Date(pts[pts.length - 1].date) || t0 + 1;
  const x = (d: string) => pad + ((+new Date(d) - t0) / Math.max(1, t1 - t0)) * (W - 2 * pad);
  const y = (v: number) => H - pad - ((v - lo) / Math.max(1, hi - lo)) * (H - 2 * pad);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="spark" role="img" aria-label={`Weight over time, ${pts[0].weight_lb} to ${pts[pts.length - 1].weight_lb} pounds`}>
      {target ? <line x1={pad} x2={W - pad} y1={y(target)} y2={y(target)} stroke="var(--muted)" strokeDasharray="4 4" /> : null}
      <polyline fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={pts.map((q) => `${x(q.date)},${y(q.weight_lb)}`).join(" ")} />
      {pts.map((q) => <circle key={q.date} cx={x(q.date)} cy={y(q.weight_lb)} r="3" fill="var(--accent)" />)}
    </svg>
  );
}
