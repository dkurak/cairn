"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import Rundown from "@/components/Rundown";
import { createClient } from "@/lib/supabase/client";
import { exerciseCount, needsGear } from "@/lib/finder";
import { categoryLabel } from "@/lib/stats";
import type { Workout } from "@/lib/types";

// The shared library, read-only. Saving, planning and editing need an account.
export default function Browse() {
  const [list, setList] = useState<Workout[] | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    createClient().from("workouts").select("id, name, category, owner_id, rundown, notes").is("owner_id", null).order("name")
      .then(({ data }) => setList(((data ?? []) as unknown as Workout[])));
  }, []);
  const cats = useMemo(() => ["All", ...[...new Set((list ?? []).map((w) => w.category))].sort()], [list]);
  const shown = (list ?? []).filter((w) => (cat === "All" || w.category === cat) && w.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="page narrow">
      <h1>Workouts</h1>
      <p className="note m0">The shared library. Tap one to see every set and rep. <Link href="/login?mode=signup">Create an account</Link> to put them in a plan or make your own.</p>
      <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search workouts" aria-label="Search workouts" />
      <div className="pills" role="group" aria-label="Category">
        {cats.map((c) => <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)}>{c === "All" ? c : categoryLabel(c)}</button>)}
      </div>
      <section className="card">
        {list === null ? <span className="empty">Loading…</span> : (
          <ul className="list">
            {shown.map((w) => (
              <li key={w.id} className="guestrow">
                <button className="rowbtn" aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? null : w.id)}>
                  <span><strong>{w.name}</strong><br /><span className="meta">{exerciseCount(w)} exercises · {needsGear(w) ? "weights or gear" : "no equipment"}</span></span>
                  <span className="tag">{categoryLabel(w.category)}</span>
                </button>
                {open === w.id && <div className="stack"><Rundown workout={w} />{w.notes && <span className="note">{w.notes}</span>}</div>}
              </li>
            ))}
            {!shown.length && <li className="empty">No workouts match.</li>}
          </ul>
        )}
      </section>
    </div>
  );
}
