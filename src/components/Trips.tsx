"use client";
// Trips: plan them ahead so the program bends around them. A card on the Plan page, and a banner on Today when one starts.
import { useState } from "react";
import { useApp } from "./AppProvider";
import { ConfirmButton, SectionCard, Tag } from "./ui";
import { setTravel } from "@/lib/actions";
import { dateRange, daysBetween, shortDate } from "@/lib/format";
import { activeProgram } from "@/lib/programs";
import { gearLabel, pastTrips, tripOn, tripWeeks, upcomingTrips } from "@/lib/trips";
import type { Trip } from "@/lib/types";

const blank = (today: string) => ({ place: "", start: today, end: today, gear: "bodyweight" as Trip["gear"], jog: false, notes: "" });

export default function Trips() {
  const { data, sb, uid, today, run, askCoach } = useApp();
  const [form, setForm] = useState<(ReturnType<typeof blank> & { id?: string }) | null>(null);
  const [err, setErr] = useState("");
  const prog = activeProgram(data);
  const upcoming = upcomingTrips(data.trips, today);
  const past = pastTrips(data.trips, today).slice(0, 3);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    if (form.end < form.start) return setErr("The end date is before the start.");
    setErr("");
    const row = { user_id: uid, place: form.place.trim(), start_date: form.start, end_date: form.end, gear: form.gear, jog: form.jog, notes: form.notes.trim() };
    const ok = await run(async () => {
      const { error } = form.id ? await sb.from("trips").update(row).eq("id", form.id) : await sb.from("trips").insert(row);
      if (error) throw new Error(/relation|trips/.test(error.message) ? "Trips need a database update (migration 0014) first." : error.message);
    }, "Couldn't save that trip. Try again.");
    if (ok) {
      setForm(null);
      // a new trip in the middle of a program: offer to bend it
      if (!form.id && prog) { const wk = tripWeeks(prog, { ...row, id: "" } as Trip); if (wk.length) askCoach(`I have a trip${row.place ? ` to ${row.place}` : ""} from ${row.start_date} to ${row.end_date} (${gearLabel(row as unknown as Trip)}). Can you adapt my "${prog.title}" program for those weeks?`, false); }
    }
  }

  const planAround = (t: Trip) => askCoach(`Adapt my "${prog?.title}" program around my ${t.place || "trip"} trip (${t.start_date} to ${t.end_date}, ${gearLabel(t)}).${t.notes ? ` ${t.notes}.` : ""} Draft the weeks it touches.`);
  const row = (t: Trip) => {
    const weeks = prog ? tripWeeks(prog, t) : [];
    const n = daysBetween(today, t.start_date);
    return (
      <li key={t.id}>
        <span>
          <strong>{t.place || "Trip"}</strong> <Tag>{tripOn([t], today) ? "Now" : n > 0 ? `in ${n} day${n === 1 ? "" : "s"}` : "Done"}</Tag>
          <br /><span className="meta">{dateRange(t.start_date, t.end_date)} · {gearLabel(t)}{weeks.length ? ` · weeks ${weeks[0]}${weeks.length > 1 ? `-${weeks[weeks.length - 1]}` : ""} of ${prog?.title}` : ""}</span>
          {t.notes && <><br /><span className="meta">{t.notes}</span></>}
        </span>
        <span className="row nowrap gap-6">
          {prog && weeks.length > 0 && t.end_date >= today && <button onClick={() => planAround(t)}>Plan around it</button>}
          <button className="link" onClick={() => setForm({ id: t.id, place: t.place, start: t.start_date, end: t.end_date, gear: t.gear, jog: t.jog, notes: t.notes })}>Edit</button>
          <ConfirmButton ariaLabel={`Delete the ${t.place || "trip"} trip`} confirmLabel="Delete?" onConfirm={() => void run(async () => { const { error } = await sb.from("trips").delete().eq("id", t.id); if (error) throw error; })}>✕</ConfirmButton>
        </span>
      </li>
    );
  };

  return (
    <SectionCard title="Trips" aside={upcoming.length ? `${upcoming.length} coming up` : undefined}>
      {upcoming.length ? <ul className="list tripsl">{upcoming.map(row)}</ul> : <span className="empty">No trips planned. Add one and the coach can bend your program around it - no gym, more jogging, whatever you&apos;ll have.</span>}
      {past.length > 0 && <details className="more"><summary>Past trips</summary><ul className="list tripsl">{past.map(row)}</ul></details>}
      {form ? (
        <form className="stack tripform" onSubmit={save}>
          <label htmlFor="tp">Where</label>
          <input id="tp" className="textinput" value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} placeholder="Austin" />
          <div className="row nowrap gap-6 wrapsm">
            <span className="stack"><label htmlFor="tf">From</label><input id="tf" className="textinput" type="date" required value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value, end: form.end < e.target.value ? e.target.value : form.end })} /></span>
            <span className="stack"><label htmlFor="tt">To</label><input id="tt" className="textinput" type="date" required min={form.start} value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></span>
          </div>
          <span className="lbl">What will you have?</span>
          <div className="pills" role="group" aria-label="Gear">
            <button type="button" aria-pressed={form.gear === "gym"} onClick={() => setForm({ ...form, gear: "gym" })}>A gym</button>
            <button type="button" aria-pressed={form.gear === "bodyweight"} onClick={() => setForm({ ...form, gear: "bodyweight" })}>No gym</button>
          </div>
          <span className="lbl">Jogging?</span>
          <div className="pills" role="group" aria-label="Jogging">
            <button type="button" aria-pressed={form.jog} onClick={() => setForm({ ...form, jog: true })}>More of it</button>
            <button type="button" aria-pressed={!form.jog} onClick={() => setForm({ ...form, jog: false })}>Not especially</button>
          </div>
          <label htmlFor="tn">Anything else</label>
          <input id="tn" className="textinput" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="No snow, family visit, hills to run..." />
          {err && <span className="status" role="alert">{err}</span>}
          <div className="row"><button className="primary">{form.id ? "Save trip" : "Add trip"}</button><button type="button" onClick={() => { setForm(null); setErr(""); }}>Cancel</button></div>
        </form>
      ) : <div className="row"><button onClick={() => setForm(blank(today))}>+ Add a trip</button></div>}
    </SectionCard>
  );
}

/** Today: a trip that has started but travel mode is off - offer to switch (never switches by itself). */
export function TripBanner() {
  const { data, sb, today, run } = useApp();
  const t = tripOn(data.trips, today);
  const [gone, setGone] = useState(() => { try { return !!t && localStorage.getItem(`cairn.trip.${t.id}`) === "1"; } catch { return false; } });
  if (!t || data.state.travel || gone) return null;
  const dismiss = () => { setGone(true); try { localStorage.setItem(`cairn.trip.${t.id}`, "1"); } catch { /* ignore */ } };
  return (
    <div className="banner good">
      <strong>{t.place || "Your trip"} · until {shortDate(t.end_date)}</strong>
      <span>Your trip has started ({gearLabel(t)}). Switch to travel mode for hotel-room workouts?</span>
      <div className="row">
        <button className="primary" onClick={() => void run(() => setTravel(sb, data.state, true, { gear: t.gear, jog: t.jog, returns: t.end_date }, { workouts: data.workouts }))}>Switch to travel mode</button>
        <button onClick={dismiss}>Not now</button>
      </div>
    </div>
  );
}
