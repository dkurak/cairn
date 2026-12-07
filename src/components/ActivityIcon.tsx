// Simple one-colour activity icons (they take the text colour): a skier going up (tour), a skier going down
// (resort), a couch (rest) and a dumbbell (workout). Used on the log tiles and in the program plan grid.
import type { ActivityKind } from "@/lib/types";

const PATHS: Record<ActivityKind, React.ReactNode> = {
  tour: (
    <>
      <circle cx="14.3" cy="3.8" r="2.2" fill="currentColor" stroke="none" />
      <g strokeWidth="3"><path d="M13.4 6.9 11.8 12l3.6 1.7 1.1 3" /><path d="M11.8 12l-2.8 3.4-2.4 3.2" /><path d="M13.2 8.4l3.4 1.4" /></g>
      <path d="M16.6 9.8l1.8 6.2M12.6 8.6 8.6 18.8" strokeWidth="1.4" />
      <path d="M2.5 20.6l19-5" />
    </>
  ),
  resort: (
    <>
      <circle cx="16" cy="4.5" r="2.2" fill="currentColor" stroke="none" />
      <g strokeWidth="3"><path d="M14.2 7.6 10.7 11.4l4 1.9-1.8 3.7" /><path d="M13.7 8.4l3.3 1.9" /></g>
      <path d="M17 10.3l3 8.2" strokeWidth="1.4" />
      <path d="M2.5 14.6l19 5" />
    </>
  ),
  rest: (
    <>
      <path d="M5 11V8.5A2 2 0 0 1 7 6.5h10a2 2 0 0 1 2 2V11" />
      <path d="M3.5 11.5a1.5 1.5 0 0 1 3 0V14h11v-2.5a1.5 1.5 0 0 1 3 0V17h-17z" />
      <path d="M5.5 17v2M18.5 17v2" />
      <path d="M14.5 2.5h3l-3 3h3" strokeWidth="1.4" />
    </>
  ),
  workout: <path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" />,
};

export default function ActivityIcon({ kind, className = "aicon" }: { kind: ActivityKind; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[kind]}
    </svg>
  );
}
