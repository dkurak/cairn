"use client";
// Coach topics: the chat is a stream of thought; this page is the same Q&A filed by topic. Search it, read a topic like
// a chat, move a Q&A to another topic, and let the coach organize what hasn't been filed yet.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./AppProvider";
import IntroNudge from "./IntroNudge";
import { needsIntro } from "@/lib/sets";
import { Rich } from "./Chat";
import ProposalCard from "./ProposalCard";
import AutoTextarea from "./AutoTextarea";
import { ConfirmButton, PageHeader, SectionCard } from "./ui";
import type { CoachRow, CoachTopic } from "@/lib/types";

type Row = CoachRow & { topic_id: string | null };
const SEL = "id, role, content, proposal, proposal_status, created_at, topic_id";
const NONE = "none"; // the "not organized yet" bucket

/** a Q&A: what you said, then the reply, actions and cards that came with it */
function turnsOf(rows: Row[]): Row[][] {
  const out: Row[][] = [];
  for (const r of rows) { if (r.role === "user" || !out.length) out.push([r]); else out[out.length - 1].push(r); }
  return out;
}
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export default function CoachTopics() {
  const { sb, uid, data, saveProposal, setCoachOpen, openIntro } = useApp();
  const [topics, setTopics] = useState<CoachTopic[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [sel, setSel] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [ready, setReady] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [rows, sending, sel]);

  const loadTopics = useCallback(async () => {
    const [t, m] = await Promise.all([
      sb.from("coach_topics").select("id, title, summary, created_at, updated_at").eq("user_id", uid).order("updated_at", { ascending: false }),
      sb.from("coach_messages").select("topic_id").eq("user_id", uid).eq("role", "user").limit(5000),
    ]);
    if (t.error || m.error) { setReady(false); setTopics([]); return; }
    setTopics((t.data ?? []) as CoachTopic[]);
    const c: Record<string, number> = {};
    for (const r of (m.data ?? []) as { topic_id: string | null }[]) c[r.topic_id ?? NONE] = (c[r.topic_id ?? NONE] ?? 0) + 1;
    setCounts(c);
  }, [sb, uid]);
  useEffect(() => { void loadTopics(); }, [loadTopics]);

  const loadRows = useCallback(async (id: string) => {
    let qy = sb.from("coach_messages").select(SEL).eq("user_id", uid).order("created_at", { ascending: true }).limit(400);
    qy = id === NONE ? qy.is("topic_id", null) : qy.eq("topic_id", id);
    const { data } = await qy;
    setRows((data ?? []) as Row[]);
  }, [sb, uid]);
  useEffect(() => { if (sel) void loadRows(sel); }, [sel, loadRows]);

  // search: topic titles and summaries filter the list; the words inside Q&As come back as hits
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits(null); return; }
    const t = setTimeout(async () => {
      const safe = term.replace(/[%,()]/g, " ");
      const { data } = await sb.from("coach_messages").select(SEL).eq("user_id", uid).in("role", ["user", "assistant"]).ilike("content", `%${safe}%`).order("created_at", { ascending: false }).limit(30);
      setHits((data ?? []) as Row[]);
    }, 250);
    return () => clearTimeout(t);
  }, [q, sb, uid]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (topics ?? []).filter((t) => !term || t.title.toLowerCase().includes(term) || t.summary.toLowerCase().includes(term));
  }, [topics, q]);
  const titleOf = (id: string | null) => (id ? topics?.find((t) => t.id === id)?.title ?? "Topic" : "Not organized yet");

  async function organize() {
    setBusy(true); setMsg("");
    let total = 0, left = -1, failed = false;
    try {
      for (let i = 0; i < 6 && left !== 0; i++) { // 60 Q&As a pass
        const res = await fetch("/api/organize", { method: "POST" });
        const j = await res.json().catch(() => null);
        if (!res.ok || !j) { setMsg(j?.error ?? "Couldn't organize right now. Try again."); failed = true; break; }
        total += j.organized; left = j.remaining;
        if (!j.organized) break;
      }
      if (!failed) setMsg(total ? `Filed ${total} Q&A${total === 1 ? "" : "s"}${left > 0 ? ` - ${left} left, run it again for the rest` : ""}.` : "Nothing new to organize.");
    } finally { setBusy(false); await loadTopics(); if (sel) await loadRows(sel); }
  }

  async function move(ids: string[], to: string | null, newTitle?: string) {
    let target = to;
    if (newTitle?.trim()) {
      const { data, error } = await sb.from("coach_topics").insert({ user_id: uid, title: newTitle.trim().slice(0, 80) }).select("id").single();
      if (error || !data) { setMsg("Couldn't make that topic."); return; }
      target = data.id as string;
    }
    const { error } = await sb.from("coach_messages").update({ topic_id: target }).in("id", ids);
    if (error) { setMsg("Couldn't move that."); return; }
    if (target) await sb.from("coach_topics").update({ updated_at: new Date().toISOString() }).eq("id", target);
    await loadTopics(); if (sel) await loadRows(sel);
  }
  async function rename(id: string, title: string) {
    if (!title.trim()) return;
    setTopics((t) => (t ?? []).map((x) => (x.id === id ? { ...x, title } : x)));
    await sb.from("coach_topics").update({ title: title.trim().slice(0, 80) }).eq("id", id);
  }
  async function remove(id: string) {
    await sb.from("coach_topics").delete().eq("id", id); // its Q&As go back to "not organized yet"
    setSel(null); await loadTopics();
  }

  /** keep talking inside the open topic: the coach sees this topic's earlier Q&As */
  async function send() {
    const t = text.trim();
    if (!t || sending || !sel || sel === NONE) return;
    setText(""); setSending(true); setMsg("");
    const topic = sel;
    setRows((r) => [...r, { id: `tmp${Date.now()}`, role: "user", content: t, proposal: null, proposal_status: null, created_at: new Date().toISOString(), topic_id: topic }]);
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t, topic_id: topic }) });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j) throw new Error(j?.error ?? "The coach didn't answer. Try again.");
      const got = (j.rows as CoachRow[]).map((r) => ({ ...r, topic_id: topic }));
      setRows((r) => [...r, ...got]);
      if (got.some((r) => r.role === "act")) window.dispatchEvent(new Event("cairn:reload"));
      void loadTopics();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Couldn't reach the coach."); }
    finally { setSending(false); }
  }
  async function setStatus(id: string, status: "saved" | "discarded") {
    setRows((r) => r.map((x) => (x.id === id ? { ...x, proposal_status: status } : x)));
    await sb.from("coach_messages").update({ proposal_status: status }).eq("id", id);
  }

  const current = sel && sel !== NONE ? topics?.find((t) => t.id === sel) : null;
  const unfiled = counts[NONE] ?? 0;

  return (
    <div className="page wide">
      <PageHeader title="Coach topics">
        <button className="pill" onClick={() => { window.dispatchEvent(new Event("cairn:newchat")); setCoachOpen(true); }}>+ New chat</button>
        {data.profile.onboarded_at !== undefined && <button className="pill" onClick={() => openIntro(needsIntro(data.profile) ? "start" : "refresh")}>{needsIntro(data.profile) ? "Quick start" : "Redo my intro"}</button>}
        <button className="pill primary" disabled={busy || !ready} onClick={organize}>{busy ? "Organizing…" : unfiled ? `Organize ${unfiled} new` : "Organize"}</button>
      </PageHeader>
      <p className="note m0">Chat however you like. The coach files it into topics here, and you can keep talking in any of them.{msg ? <> <strong>{msg}</strong></> : null}</p>
      <IntroNudge />
      {!ready && <SectionCard><span className="empty">Topics need a database update (migration 0012) first.</span></SectionCard>}
      <input className="topicsearch" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search topics and everything you've asked" aria-label="Search coach topics" />

      {hits && (
        <SectionCard title={`In your chats (${hits.length}${hits.length === 30 ? "+" : ""})`}>
          {hits.length ? (
            <ul className="list">
              {hits.map((h) => (
                <li key={h.id}><button className="link tleft" onClick={() => { setSel(h.topic_id ?? NONE); setQ(""); }}>
                  <span className="meta">{when(h.created_at)} · {titleOf(h.topic_id)} · {h.role === "user" ? "you" : "coach"}</span>
                  <span>{h.content.length > 160 ? `${h.content.slice(0, 160)}…` : h.content}</span>
                </button></li>
              ))}
            </ul>
          ) : <span className="empty">No matches.</span>}
        </SectionCard>
      )}

      <div className={`topics ${sel ? "viewing" : ""}`}>
        <div className="tlist stack">
          {unfiled > 0 && <button className={`topic ${sel === NONE ? "on" : ""}`} onClick={() => setSel(NONE)}><strong>Not organized yet</strong><span className="meta">{unfiled} Q&amp;A{unfiled === 1 ? "" : "s"}</span></button>}
          {shown.map((t) => (
            <button key={t.id} className={`topic ${sel === t.id ? "on" : ""}`} onClick={() => setSel(t.id)}>
              <strong>{t.title}</strong>
              {t.summary && <span className="clamp2">{t.summary}</span>}
              <span className="meta">{counts[t.id] ?? 0} Q&amp;A{(counts[t.id] ?? 0) === 1 ? "" : "s"} · {when(t.updated_at)}</span>
            </button>
          ))}
          {topics && !topics.length && ready && <span className="empty">No topics yet. Tap Organize and the coach will file your chats.</span>}
        </div>

        <div className="tdetail">
          {sel ? (
            <>
              <div className="thead">
                <button className="link backlink" onClick={() => setSel(null)}>‹ Topics</button>
                {current ? <input key={current.id} className="topictitle" defaultValue={current.title} onBlur={(e) => e.target.value !== current.title && void rename(current.id, e.target.value)} aria-label="Topic title" /> : <h2 className="m0">Not organized yet</h2>}
                {current && <ConfirmButton ariaLabel={`Delete topic ${current.title}`} confirmLabel="Delete topic?" onConfirm={() => remove(current.id)}>✕</ConfirmButton>}
              </div>
              {current?.summary && <span className="note">{current.summary}</span>}
              <div className="tlog" ref={logRef} aria-live="polite">
                {turnsOf(rows).map((t, ti, all) => {
                  const day = new Date(t[0].created_at).toDateString();
                  const newDay = ti === 0 || new Date(all[ti - 1][0].created_at).toDateString() !== day;
                  return (
                    <Fragment key={t[0].id}>
                      {newDay && <div className="daysep" role="separator"><span>{new Date(t[0].created_at).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</span></div>}
                      <div className="turn">
                        {true ? (
                          <span className="turnmenu">
                            {menuFor === t[0].id
                              ? <MoveTo topics={topics ?? []} from={sel === NONE ? null : sel} onMove={(to, nt) => { setMenuFor(null); void move(t.map((r) => r.id), to, nt); }} />
                              : <button className="link" aria-label="Wrong topic? Move this" title="Move to another topic" onClick={() => setMenuFor(t[0].id)}>⋯</button>}
                          </span>
                        ) : null}
                        {t.map((m) => m.proposal
                          ? <ProposalCard key={`${m.id}:${m.proposal_status}`} proposal={m.proposal} data={data} status={m.proposal_status} onSave={saveProposal} onStatus={(st) => void setStatus(m.id, st)} />
                          : <div key={m.id} className={`msg ${m.role === "user" ? "me" : m.role === "act" ? "act" : "ai"}`}>{m.role === "assistant" ? <Rich text={m.content} /> : m.content}</div>)}
                      </div>
                    </Fragment>
                  );
                })}
                {!rows.length && <span className="empty">Nothing here yet. Say something below to start this topic.</span>}
                {sending && <div className="msg ai thinking" role="status"><span className="dots" aria-hidden="true"><i /><i /><i /></span><span>Thinking</span></div>}
              </div>
              {sel !== NONE && (
                <form className="chat-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
                  <AutoTextarea value={text} onChange={(e) => setText(e.target.value)} placeholder={`Continue in "${current?.title ?? "this topic"}"…`} aria-label="Message the coach in this topic" />
                  <button type="submit" disabled={sending}>Send</button>
                </form>
              )}
            </>
          ) : ready ? <span className="empty hide-narrow">Pick a topic to read it and keep the conversation going.</span> : null}
        </div>
      </div>
    </div>
  );
}

/** move this Q&A to another topic, a new one, or back to "not organized" */
function MoveTo({ topics, from, onMove }: { topics: CoachTopic[]; from: string | null; onMove: (to: string | null, newTitle?: string) => void }) {
  const [fresh, setFresh] = useState(false);
  const [title, setTitle] = useState("");
  if (fresh) {
    return (
      <span className="row nowrap gap-6">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New topic" aria-label="New topic title" autoFocus />
        <button disabled={!title.trim()} onClick={() => { onMove(null, title); setFresh(false); setTitle(""); }}>Move</button>
        <button className="link" onClick={() => setFresh(false)}>Cancel</button>
      </span>
    );
  }
  return (
    <select aria-label="Move to topic" value="" onChange={(e) => { const v = e.target.value; if (v === "+new") setFresh(true); else if (v === NONE) onMove(null); else if (v) onMove(v); }}>
      <option value="">Move to…</option>
      {topics.filter((t) => t.id !== from).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
      <option value="+new">+ New topic…</option>
      {from && <option value={NONE}>Not organized</option>}
    </select>
  );
}
