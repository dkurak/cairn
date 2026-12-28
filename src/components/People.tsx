"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { SectionCard, Tag } from "./ui";
import { shortDate } from "@/lib/format";

type Person = { id: string; name: string; email: string; role: string; joined: string; intro_done: boolean; last_log: string | null; progress?: { stage: string } };

/** Admin only (Profile page): who's on Cairn, add someone (sign-ups stay closed), and hand them a sign-in link. */
export default function People() {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ who: string; url: string; existed?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/people");
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(j.error ?? "Couldn't load people.");
    setPeople(j.people);
    setNotes(j.notes ?? {});
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function post(body: Record<string, unknown>) {
    setErr(""); setBusy(true); setCopied(false);
    try {
      const r = await fetch("/api/people", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? "Something went wrong."); return null; }
      return j;
    } finally { setBusy(false); }
  }

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    const j = await post({ action: "invite", name, email, note });
    if (!j) return;
    setLink({ who: name || email, url: j.link, existed: j.existed });
    setName(""); setEmail(""); setNote("");
    void load();
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); }
  }

  return (
    <SectionCard title="People" aside={people ? `${people.length} on Cairn` : undefined}>
      <span className="note">Sign-ups are closed, so add people here. Each gets their own plan, log, workouts and coach.</span>
      <Link className="recap-link" href="/people">See how far everyone's got ›</Link>
      {people && (
        <ul className="list">
          {people.map((p) => (
            <li key={p.id}>
              <span>
                <strong>{p.name}</strong>{p.role === "admin" && <> <Tag>admin</Tag></>}{p.role !== "admin" && p.progress && <> <Tag>{p.progress.stage}</Tag></>}<br />
                <span className="meta">{p.email} · joined {shortDate(p.joined)}{p.last_log ? ` · last log ${shortDate(p.last_log)}` : " · nothing logged yet"}</span>
                {editing === p.id && (
                  <span className="stack">
                    <textarea className="textinput" rows={3} value={notes[p.id] ?? ""} onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })} aria-label={`Note for ${p.name}'s coach`} />
                    <span className="row">
                      <button className="primary" disabled={busy} onClick={async () => { if (await post({ action: "note", id: p.id, note: notes[p.id] ?? "" })) setEditing(null); }}>Save note</button>
                      <button onClick={() => setEditing(null)}>Cancel</button>
                    </span>
                  </span>
                )}
              </span>
              {p.role !== "admin" && (
                <span className="row nowrap gap-6 self-start">
                  <button className="link" onClick={() => setEditing(editing === p.id ? null : p.id)}>Coach note</button>
                  <button className="link" disabled={busy} onClick={async () => { const j = await post({ action: "link", id: p.id }); if (j) setLink({ who: p.name, url: j.link }); }}>Sign-in link</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {link && (
        <div className="stack" role="status">
          <strong>{link.existed ? `${link.who} already has an account.` : `${link.who} is in.`} Send them this link:</strong>
          <input className="textinput" readOnly value={link.url} onFocus={(e) => e.target.select()} aria-label="Sign-in link" />
          <div className="row">
            <button className="primary" onClick={() => void copy(link.url)}>{copied ? "Copied" : "Copy link"}</button>
            <button onClick={() => setLink(null)}>Done</button>
          </div>
          <span className="note">It signs them in once, on any device, and expires in about an hour. Make a new one any time (Sign-in link). Once in, they can set a password on their Profile, and the coach starts with a quick intro - a few taps, then a starter week.</span>
        </div>
      )}

      <form className="stack" onSubmit={invite}>
        <strong>Add someone</strong>
        <label htmlFor="inv-name">First name</label>
        <input id="inv-name" className="textinput" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        <label htmlFor="inv-email">Email</label>
        <input id="inv-email" className="textinput" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" required />
        <label htmlFor="inv-note">Note for their coach (optional)</label>
        <textarea id="inv-note" className="textinput" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What you know that would help: which workout set to lead with, what they're into, anything to go easy on. The coach checks it with them." />
        <div className="row"><button className="primary" disabled={busy || !email}>Add and get a sign-in link</button></div>
      </form>
      {err && <span className="status" role="alert">{err}</span>}
    </SectionCard>
  );
}
