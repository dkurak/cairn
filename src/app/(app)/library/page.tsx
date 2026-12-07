"use client";
import { useMemo, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { PageHeader, SectionCard } from "@/components/ui";
import WorkoutHistory from "@/components/WorkoutHistory";
import WorkoutTile from "@/components/WorkoutTile";
import { WatchCard } from "@/components/Watch";
import Link from "next/link";
import { myWorkouts, pickedSets, sharedSets } from "@/lib/sets";

export default function Library() {
  const { data } = useApp();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [open, setOpen] = useState<string | null>(null);
  const [history, setHistory] = useState<string | null>(null);
  const [everything, setEverything] = useState(false);
  // your sets only (Profile > Workout sets), unless you ask to see everything
  const narrowed = pickedSets(data.profile);
  const base = useMemo(() => (everything || !narrowed ? data.workouts : myWorkouts(data)), [everything, narrowed, data]);
  const cats = useMemo(() => ["All", ...[...new Set(base.map((w) => w.category))].sort()], [base]);
  const list = base.filter((w) => (cat === "All" || w.category === cat) && w.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="page">
      <PageHeader title="Library" coach={{ text: "I'd like a new set of workouts. I want to focus on: " }} />
      <WatchCard />
      <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search workouts" aria-label="Search workouts" />
      <div className="pills" role="group" aria-label="Category">
        {cats.map((c) => <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      {narrowed && (
        <p className="note m0">
          {everything ? "Showing every shared set. " : `Showing your sets (${data.profile.library!.join(", ")}) and your own workouts. `}
          <button className="link" onClick={() => setEverything(!everything)}>{everything ? "Just mine" : `Show all ${sharedSets(data.workouts).length} sets`}</button>
          {" · "}<Link href="/account">Change sets</Link>
        </p>
      )}
      <SectionCard>
        <ul className="list">
          {list.map((w) => (
            <WorkoutTile
              key={w.id}
              w={w}
              open={open === w.id}
              onToggle={() => setOpen(open === w.id ? null : w.id)}
              history={history === w.id}
              onHistory={() => setHistory(history === w.id ? null : w.id)}
            >
              {history === w.id && <WorkoutHistory w={w} />}
            </WorkoutTile>
          ))}
          {!list.length && <li className="empty">No workouts match.</li>}
        </ul>
      </SectionCard>
    </div>
  );
}
