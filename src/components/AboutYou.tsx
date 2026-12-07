"use client";
import { useState } from "react";
import { useApp } from "./AppProvider";
import { SectionCard } from "./ui";
import { saveIntro, setLibrarySets } from "@/lib/actions";
import { normalizeSets, pickedSets, sharedSets, usesSet } from "@/lib/sets";
import { INTRO_FIELDS, INTRO_LABELS, type Intro } from "@/lib/types";

/** Profile: what the coach's intro interview learned, editable, with a way to redo it. */
export function IntroCard() {
  const { sb, uid, data, run, askCoach } = useApp();
  const p = data.profile;
  const [intro, setIntro] = useState<Intro>(p.intro ?? {});
  const [saved, setSaved] = useState("");
  if (p.onboarded_at === undefined) return null; // migration 0015 not applied
  const empty = !INTRO_FIELDS.some((k) => p.intro?.[k]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaved("");
    if (await run(() => saveIntro(sb, uid, intro))) setSaved("Saved.");
  }

  return (
    <SectionCard title="What your coach knows" onSubmit={save}>
      <span className="note">
        {empty ? "Nothing yet - the coach learns this in a short intro chat." : "From your intro chat with the coach. Change anything that's off; the coach reads it every time."}
      </span>
      <div className="row">
        <button type="button" className={empty ? "primary" : ""} onClick={() => askCoach(empty ? "Hi! Let's do my intro interview." : "Can we redo my intro? Some things have changed.")}>
          {empty ? "Start the intro with the coach" : "Redo it with the coach"}
        </button>
      </div>
      {!empty && (
        <>
          {INTRO_FIELDS.map((k) => (
            <span key={k} className="stack">
              <label htmlFor={`intro-${k}`}>{INTRO_LABELS[k]}</label>
              <textarea id={`intro-${k}`} className="textinput" rows={2} value={intro[k] ?? ""} onChange={(e) => setIntro({ ...intro, [k]: e.target.value })} />
            </span>
          ))}
          <div className="row">
            <button className="primary">Save</button>
            {saved && <span className="note" role="status">{saved}</span>}
          </div>
        </>
      )}
    </SectionCard>
  );
}

/** Profile: which shared workout sets show in your Library and the coach's plans. */
export function SetsCard() {
  const { sb, uid, data, run } = useApp();
  const p = data.profile;
  const sets = sharedSets(data.workouts);
  if (p.onboarded_at === undefined || sets.length < 2) return null; // migration 0015 not applied, or nothing to choose
  const toggle = (name: string) => {
    const now = sets.filter((s) => usesSet(p, s.name)).map((s) => s.name);
    const next = now.includes(name) ? now.filter((x) => x !== name) : [...now, name];
    const library = normalizeSets(next, data.workouts);
    if (!next.length) return; // keep at least one
    void run(() => setLibrarySets(sb, uid, library), undefined, (d) => ({ ...d, profile: { ...d.profile, library } }));
  };
  return (
    <SectionCard title="Workout sets" aside={pickedSets(p) ? `${p.library!.length} of ${sets.length}` : "all"}>
      <span className="note">The shared library comes in sets. Pick the ones you use: your Library and the coach stick to them. Your own workouts and anything in your plan always show.</span>
      <div className="pills wide" role="group" aria-label="Workout sets">
        {sets.map((s) => (
          <button key={s.name} type="button" aria-pressed={usesSet(p, s.name)} onClick={() => toggle(s.name)}>{s.name} · {s.count}</button>
        ))}
      </div>
    </SectionCard>
  );
}
