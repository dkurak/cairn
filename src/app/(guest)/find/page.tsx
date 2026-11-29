"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Rundown from "@/components/Rundown";
import { createClient } from "@/lib/supabase/client";
import { FOCUS, TIME, recommend, type Focus, type Gear, type Time } from "@/lib/finder";
import type { Workout } from "@/lib/types";

export default function Find() {
  const [list, setList] = useState<Workout[]>([]);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [time, setTime] = useState<Time | null>(null);
  const [gear, setGear] = useState<Gear | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    createClient().from("workouts").select("id, name, category, owner_id, rundown, notes").is("owner_id", null).order("name")
      .then(({ data }) => setList(((data ?? []) as unknown as Workout[])));
  }, []);
  const ready = focus && time && gear;
  const matches = ready ? recommend(list, { focus, time, gear }) : [];

  const Q = ({ title, children }: { title: string; children: React.ReactNode }) => <div className="stack"><strong>{title}</strong><div className="pills">{children}</div></div>;

  return (
    <div className="page narrow">
      <h1>Find a workout</h1>
      <p className="note m0">Three quick questions. No account needed.</p>
      <section className="card stack">
        <Q title="What do you want?">{FOCUS.map((f) => <button key={f.key} type="button" aria-pressed={focus === f.key} onClick={() => setFocus(f.key)}>{f.label}</button>)}</Q>
        <Q title="How long?">{TIME.map((t) => <button key={t.key} type="button" aria-pressed={time === t.key} onClick={() => setTime(t.key)}>{t.label}</button>)}</Q>
        <Q title="What do you have?">
          <button type="button" aria-pressed={gear === "none"} onClick={() => setGear("none")}>Nothing - bodyweight</button>
          <button type="button" aria-pressed={gear === "weights"} onClick={() => setGear("weights")}>Weights or a gym</button>
        </Q>
      </section>
      {ready && (
        <section className="stack" aria-live="polite">
          <h2 className="m0">{matches.length ? "Try these" : "Nothing fits that exactly"}</h2>
          {matches.map((m, i) => (
            <div key={m.w.id} className="card stack">
              <div className="row between"><strong>{i === 0 ? "★ " : ""}{m.w.name}</strong><button className="link" onClick={() => setOpen(open === m.w.id ? null : m.w.id)} aria-expanded={open === m.w.id}>{open === m.w.id ? "Hide" : "See it"}</button></div>
              <span className="meta">{m.why.join(" · ")}</span>
              {open === m.w.id && <Rundown workout={m.w} />}
            </div>
          ))}
          <div className="banner good">
            <strong>Want it built around you? (coming soon)</strong>
            <span>With an account the coach turns this into a weekly plan that fits your goals, your time and anything that hurts - and keeps your log.</span>
            <div className="row"><Link href="/login?mode=signup" className="pill primary">Create an account</Link></div>
          </div>
        </section>
      )}
    </div>
  );
}
