"use client";
import { useState } from "react";
import { DAY_OPTS, ENJOY_OPTS, GOAL_OPTS, LEVEL_OPTS, MINUTE_OPTS, WHERE_OPTS, alreadyTold, questionsToAsk, savedQuick, type QuickAnswers } from "@/lib/quickIntro";
import { INTRO_LABELS, type Profile } from "@/lib/types";

export type IntroMode = "start" | "refresh";

/** The quick intro: a few taps, then the coach builds a starter week. Also the "refresh" when goals or weeks change. */
export default function IntroSheet({ profile, mode, onClose, onSend }: { profile: Profile; mode: IntroMode; onClose: () => void; onSend: (a: QuickAnswers) => Promise<void> }) {
  const prev = savedQuick(profile);
  const [a, setA] = useState<QuickAnswers>(() => {
    const { at: _at, gen: _gen, extra: _extra, ...keep } = prev ?? {};
    return keep;
  });
  const [busy, setBusy] = useState(false);
  const ask = questionsToAsk(profile, mode);
  const kept = mode === "start" ? alreadyTold(profile) : [];
  const set = (patch: Partial<QuickAnswers>) => setA((x) => ({ ...x, ...patch }));
  const toggle = (k: "goals" | "enjoy", v: string, max = 9) => {
    const cur = a[k] ?? [];
    set({ [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v].slice(-max) });
  };
  const picked = (v: boolean) => ({ "aria-pressed": v });

  return (
    <div className="sheet-wrap open" role="dialog" aria-modal="true" aria-labelledby="qi-title" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onSend(a);
        setBusy(false);
      }}>
        <h2 className="sheet-title" id="qi-title">{mode === "refresh" ? "Refresh your plan" : kept.length ? "Pick up your intro" : "Quick start"}</h2>
        <span className="note">
          {mode === "refresh"
            ? "Change what's different. The coach updates your plan and keeps what's working."
            : "A few taps, then the coach builds a starter week. Tweak it from there - no long interview."}
          {kept.length ? ` Already told the coach (kept): ${kept.map((k) => INTRO_LABELS[k].toLowerCase()).join(", ")}.` : ""}
        </span>

        {ask.includes("goals") && (
          <div className="field">
            <span className="lbl" id="qi-goals">What do you want from training? (pick up to 2)</span>
            <div className="pills wide" role="group" aria-labelledby="qi-goals">
              {GOAL_OPTS.map((g) => <button key={g} type="button" {...picked(!!a.goals?.includes(g))} onClick={() => toggle("goals", g, 2)}>{g}</button>)}
            </div>
          </div>
        )}
        {ask.includes("week") && (
          <>
            <div className="field">
              <span className="lbl" id="qi-days">Days a week</span>
              <div className="pills" role="group" aria-labelledby="qi-days">
                {DAY_OPTS.map((d) => <button key={d} type="button" {...picked(a.days === d)} onClick={() => set({ days: d })}>{d}</button>)}
              </div>
            </div>
            <div className="field">
              <span className="lbl" id="qi-min">Minutes a session</span>
              <div className="pills wide" role="group" aria-labelledby="qi-min">
                {MINUTE_OPTS.map((m) => <button key={m} type="button" {...picked(a.minutes === m)} onClick={() => set({ minutes: m })}>{m}{m >= 60 ? "+" : ""}</button>)}
              </div>
            </div>
          </>
        )}
        {ask.includes("where") && (
          <div className="field">
            <span className="lbl" id="qi-where">Where do you work out?</span>
            <div className="pills wide" role="group" aria-labelledby="qi-where">
              {WHERE_OPTS.map((w) => <button key={w} type="button" {...picked(a.where === w)} onClick={() => set({ where: w })}>{w}</button>)}
            </div>
          </div>
        )}
        {ask.includes("level") && (
          <div className="field">
            <span className="lbl" id="qi-level">Fitness right now</span>
            <div className="pills wide" role="group" aria-labelledby="qi-level">
              {LEVEL_OPTS.map((l) => <button key={l} type="button" {...picked(a.level === l)} onClick={() => set({ level: l })}>{l}</button>)}
            </div>
          </div>
        )}
        {ask.includes("enjoy") && (
          <div className="field">
            <span className="lbl" id="qi-enjoy">What do you enjoy? (any)</span>
            <div className="pills wide" role="group" aria-labelledby="qi-enjoy">
              {ENJOY_OPTS.map((x) => <button key={x} type="button" {...picked(!!a.enjoy?.includes(x))} onClick={() => toggle("enjoy", x)}>{x}</button>)}
            </div>
          </div>
        )}
        {ask.includes("pain") && (
          <div className="field">
            <span className="lbl" id="qi-pain">Any pain or injury right now?</span>
            <div className="pills wide" role="group" aria-labelledby="qi-pain">
              <button type="button" {...picked(a.pain === "none")} onClick={() => set({ pain: "none" })}>No</button>
              <button type="button" {...picked(a.pain === "yes")} onClick={() => set({ pain: "yes" })}>Yes</button>
            </div>
            {a.pain === "yes" && <input className="textinput" value={a.painWhere ?? ""} onChange={(e) => set({ painWhere: e.target.value })} placeholder="Where? e.g. right knee, low back" aria-label="Where it hurts" />}
          </div>
        )}
        {ask.includes("watch") && (
          <div className="field">
            <span className="lbl" id="qi-watch">Run workouts on a Garmin watch?</span>
            <div className="pills wide" role="group" aria-labelledby="qi-watch">
              <button type="button" {...picked(a.watch === "yes")} onClick={() => set({ watch: "yes" })}>Yes</button>
              <button type="button" {...picked(a.watch === "no")} onClick={() => set({ watch: "no" })}>No</button>
            </div>
          </div>
        )}
        <div className="field">
          <label htmlFor="qi-extra">Anything else? (optional)</label>
          <input id="qi-extra" className="textinput" value={a.extra ?? ""} onChange={(e) => set({ extra: e.target.value })} placeholder={mode === "refresh" ? "e.g. ski trip in March, less running" : "e.g. a race in May, hate burpees"} />
        </div>
        <span className="hint">Skip anything you like - the coach fills gaps with sensible defaults.</span>
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Sending…" : mode === "refresh" ? "Refresh my plan" : "Build my starter week"}</button>
        </div>
      </form>
    </div>
  );
}
