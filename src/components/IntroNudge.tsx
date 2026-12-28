"use client";
// Brings people back to the intro: "pick up where you left off" when they started it and stopped, "meet your coach"
// when they never did, and "time for a refresh?" when the plan hasn't changed in weeks. A suggestion with a "Not now".
import { useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { introStarted, refreshDue } from "@/lib/quickIntro";
import { needsIntro } from "@/lib/sets";

const STORE = "cairn.refresh.snoozed";
const SNOOZE_DAYS = 14;

/** `skipNew`: the page already shows its own intro card (Today with no plan yet). */
export default function IntroNudge({ skipNew = false }: { skipNew?: boolean }) {
  const { data, openIntro, askCoach } = useApp();
  const [snoozed, setSnoozed] = useState<number | null>(null);
  useEffect(() => { try { setSnoozed(Number(localStorage.getItem(STORE)) || 0); } catch { setSnoozed(0); } }, []);
  const p = data.profile;
  const first = p.display_name?.split(" ")[0] ?? "";

  if (needsIntro(p)) {
    const started = introStarted(p);
    if (skipNew) return null;
    return (
      <div className="banner" role="status">
        <strong>{started ? `Welcome back${first ? `, ${first}` : ""} - let's finish your intro` : "Meet your coach"}</strong>
        <span>{started ? "Your answers so far are saved. A few taps finish it, then the coach builds your starter week." : "A few taps about you, then the coach builds a starter week you can tweak."}</span>
        <div className="row">
          <button className="primary" onClick={() => openIntro("start")}>{started ? "Finish in a few taps" : "Quick start"}</button>
          <button onClick={() => askCoach(started ? "Let's pick up my intro where we left off - keep it short." : "Hi! I'm new - let's do my intro interview.")}>{started ? "Keep chatting" : "Chat instead"}</button>
        </div>
      </div>
    );
  }

  const days = refreshDue(data, new Date());
  if (days == null || snoozed === null || Date.now() - snoozed < SNOOZE_DAYS * 86_400_000) return null;
  const snooze = () => { const now = Date.now(); try { localStorage.setItem(STORE, String(now)); } catch { /* ignore */ } setSnoozed(now); };
  return (
    <div className="banner" role="status">
      <strong>Time for a refresh?</strong>
      <span>Your plan hasn&apos;t changed in {Math.floor(days / 7)} weeks. Goals or your week different now? A few taps and the coach updates it.</span>
      <div className="row">
        <button className="primary" onClick={() => openIntro("refresh")}>Refresh my plan</button>
        <button onClick={snooze}>Not now</button>
      </div>
    </div>
  );
}
