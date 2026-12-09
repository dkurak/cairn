"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { StatTile } from "@/components/charts/Charts";
import { AddPerson, DayDots, StatusTag } from "@/components/People";
import { PageHeader, SectionCard, Tag } from "@/components/ui";
import { MEASURES, PERIODS, rank, type BoardPerson, type Measure, type Period } from "@/lib/board";
import { ago, daysBetween, shortDate } from "@/lib/format";

/** Admin only: who's active, the leaderboard, add someone. Tap a person for their training, read-only. */
export default function PeoplePage() {
  const { data, today } = useApp();
  const isAdmin = data.profile.role === "admin";
  const [people, setPeople] = useState<BoardPerson[] | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/people?today=${today}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setErr(j.error ?? "Couldn't load people.");
      setErr(""); setPeople(j.people);
    } catch { setErr("Couldn't load people. Check your connection."); }
  }, [today]);
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin, load]);

  if (!isAdmin) return <div className="page"><PageHeader title="People" /><SectionCard><span className="empty">This page is for whoever runs Cairn.</span></SectionCard></div>;
  const active = people?.filter((p) => p.status === "active").length ?? 0;
  const trained = people?.filter((p) => p.scores["7d"].days > 0).length ?? 0;
  const sessions = people?.reduce((a, p) => a + p.scores["7d"].sessions, 0) ?? 0;
  const day = (d: string) => { const n = daysBetween(d, today); return n === 0 ? "today" : n === 1 ? "yesterday" : shortDate(d); };

  return (
    <div className="page">
      <PageHeader title="People" />
      {err && <span className="status" role="alert">{err}</span>}
      {!people && !err && <span className="status">Loading…</span>}
      {people && (
        <>
          <div className="kpis three">
            <StatTile label="Active" value={`${active}`} sub={`of ${people.length}, last 7 days`} />
            <StatTile label="Trained" value={`${trained}`} sub="last 7 days" />
            <StatTile label="Sessions" value={`${sessions}`} sub="last 7 days" />
          </div>
          <div className="two">
            <SectionCard title="Who's active" aside="last 14 days">
              <ul className="list">
                {people.map((p) => (
                  <li key={p.id}>
                    <Link href={`/people/${p.id}`} className="personrow">
                      <span className="row gap-6"><strong>{p.name}</strong><StatusTag p={p} />{!p.intro_done && p.status !== "invited" && <Tag>intro to do</Tag>}</span>
                      <DayDots strip={p.strip} />
                      <span className="meta muted small">{p.last_active ? `Here ${ago(p.last_active)}` : `Added ${shortDate(p.joined)}`} · {p.last ? `${p.last.what} ${day(p.last.date)}` : "nothing logged yet"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <span className="dotkey muted small"><span className="daydots"><i className="train" /></span>trained <span className="daydots"><i className="open" /></span>opened Cairn</span>
            </SectionCard>
            <Leaderboard people={people} />
          </div>
          <AddPerson onAdded={load} />
        </>
      )}
    </div>
  );
}

function Leaderboard({ people }: { people: BoardPerson[] }) {
  const [measure, setMeasure] = useState<Measure>("days");
  const [period, setPeriod] = useState<Period>("4w");
  const rows = rank(people, measure, period);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const show = (v: number) => (measure === "vert" ? `${v.toLocaleString()} ft` : measure === "streak" ? `${v} wk` : measure === "variety" ? `${v} kind${v === 1 ? "" : "s"}` : `${v} day${v === 1 ? "" : "s"}`);
  return (
    <SectionCard title="Leaderboard" aside="only you see this">
      <div className="pills wide" role="group" aria-label="Rank by">
        {MEASURES.map((m) => <button key={m.key} aria-pressed={measure === m.key} onClick={() => setMeasure(m.key)}>{m.label}</button>)}
      </div>
      {measure !== "streak" && (
        <div className="pills wide small" role="group" aria-label="Over">
          {PERIODS.map((p) => <button key={p.key} aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}>{p.label}</button>)}
        </div>
      )}
      <ol className="board">
        {rows.map((r) => (
          <li key={r.person.id} className={r.rank === 1 ? "first" : undefined}>
            <span className="place">{r.rank ?? "-"}</span>
            <span className="stack0">
              <span className="row between nowrap"><Link href={`/people/${r.person.id}`}>{r.person.name}</Link><strong>{r.rank ? show(r.value) : "Nothing yet"}</strong></span>
              <span className="bar"><i style={{ width: `${(r.value / max) * 100}%` }} /></span>
            </span>
          </li>
        ))}
      </ol>
      <span className="note muted small">{MEASURES.find((m) => m.key === measure)!.about}</span>
    </SectionCard>
  );
}
