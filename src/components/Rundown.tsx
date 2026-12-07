"use client";
import { useState } from "react";
import type { Workout } from "@/lib/types";
import { useDescription } from "./Describe";

/** A workout's sets and circuits. Under the name: a one-line description (tap for more); tap an exercise for how to do it. */
export default function Rundown({ workout, title = true }: { workout: Workout | undefined; title?: boolean }) {
  const d = useDescription(workout);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  if (!workout?.rundown) return null;
  const toggle = (k: string) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <>
      {title && <div className="rundown-title">{workout.name}</div>}
      {d && (
        <button type="button" className="wdesc" aria-expanded={more} onClick={() => setMore(!more)}>
          <span>{d.short}</span>
          {more ? <span className="wabout">{d.about}</span> : <span className="wmore">More</span>}
        </button>
      )}
      {workout.rundown.map((b, i) => {
        const rows = (
          <ul className="rundown">
            {b.rows.map(([ex, sr, tip], j) => {
              const cue = d?.exercises?.[ex];
              const k = `${i}.${j}`;
              return (
                <li key={j}>
                  {cue ? (
                    <button type="button" className="ex exbtn" aria-expanded={open.has(k)} onClick={() => toggle(k)}>{ex}</button>
                  ) : <span className="ex">{ex}</span>}
                  <span className="sr">{sr}</span>
                  {cue && open.has(k) ? <span className="howto">{cue}</span> : null}
                  {tip ? <span className="tip">{tip}</span> : null}
                </li>
              );
            })}
          </ul>
        );
        return b.label ? (
          <div className="block" key={i}>
            <div className="block-label">{b.label}</div>
            {rows}
          </div>
        ) : (
          <div key={i}>{rows}</div>
        );
      })}
    </>
  );
}
