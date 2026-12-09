"use client";
// Pieces of the admin's People pages (/people and /people/[id]).
import { useState } from "react";
import { SectionCard, Tag } from "./ui";
import type { BoardPerson, DayMark } from "@/lib/board";

/** POST /api/people. Returns the answer, or throws with a message to show. */
export async function peoplePost(body: Record<string, unknown>) {
  const r = await fetch("/api/people", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Something went wrong.");
  return j;
}

export function StatusTag({ p }: { p: BoardPerson }) {
  const s = { active: ["good", "Active"], quiet: ["warn", "Quiet"], away: [undefined, "Away"], invited: ["accent", "Invite not used"] }[p.status] as ["good" | "warn" | "accent" | undefined, string];
  return <Tag tone={s[0]}>{s[1]}</Tag>;
}

/** The last 14 days, today at the right. */
export function DayDots({ strip }: { strip: DayMark[] }) {
  const n = strip.filter((x) => x === "train").length;
  return <span className="daydots" role="img" aria-label={`Trained ${n} of the last 14 days`}>{strip.map((m, i) => <i key={i} className={m} />)}</span>;
}

export function SendLink({ who, url, existed, onDone }: { who: string; url: string; existed?: boolean; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="stack" role="status">
      <strong>{existed === undefined ? `A link for ${who}.` : existed ? `${who} already has an account.` : `${who} is in.`} Send them this:</strong>
      <input className="textinput" readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Sign-in link" />
      <div className="row">
        <button className="primary" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true), () => setCopied(false))}>{copied ? "Copied" : "Copy link"}</button>
        <button onClick={onDone}>Done</button>
      </div>
      <span className="note">Fine to text it. It works once, on any device, and expires in about an hour. They tap Get started, pick a password, and the coach starts with a short intro chat.</span>
    </div>
  );
}

/** Sign-ups are closed: the admin adds people here and sends them a link. */
export function AddPerson({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [link, setLink] = useState<{ who: string; url: string; existed: boolean } | null>(null);
  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const j = await peoplePost({ action: "invite", name, email, note });
      setLink({ who: name || email, url: j.link, existed: j.existed });
      setName(""); setEmail(""); setNote("");
      onAdded();
    } catch (x) { setErr(x instanceof Error ? x.message : "Something went wrong."); }
    setBusy(false);
  }
  if (link) return <SectionCard title="Add someone"><SendLink key={link.url} {...link} onDone={() => setLink(null)} /></SectionCard>;
  return (
    <SectionCard title="Add someone" onSubmit={invite}>
      <span className="note">Sign-ups are closed, so add people here. Each gets their own plan, log, workouts and coach.</span>
      <label htmlFor="inv-name">First name</label>
      <input id="inv-name" className="textinput" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      <label htmlFor="inv-email">Email</label>
      <input id="inv-email" className="textinput" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" required />
      <label htmlFor="inv-note">Note for their coach (optional)</label>
      <textarea id="inv-note" className="textinput" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you know that would help: which workout set to lead with, what they're into, anything to go easy on. The coach checks it with them." />
      <div className="row"><button className="primary" disabled={busy || !email}>Add and get a sign-in link</button></div>
      {err && <span className="status" role="alert">{err}</span>}
    </SectionCard>
  );
}
