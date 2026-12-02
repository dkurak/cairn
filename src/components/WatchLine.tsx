"use client";
import { useApp } from "./AppProvider";
import { watchSummary } from "@/lib/garmin/reconcile";

/** "⌚ 42 min · avg HR 118 (max 151) · 310 kcal" under a logged entry that has a watch activity (npm run garmin:import). */
export function WatchLine({ entryId }: { entryId: string }) {
  const { data } = useApp();
  const a = data.activities.find((x) => x.log_entry_id === entryId);
  const text = a ? watchSummary(a) : "";
  return text ? <span className="watchline">⌚ {text}</span> : null;
}
