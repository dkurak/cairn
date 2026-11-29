import Link from "next/link";

export const metadata = { title: "Cairn - a workout log and coach" };

const POINTS = [
  { t: "A plan that fits you", d: "Tell the coach what you're training for and how much time you have. It builds the week, and rebuilds it when life happens." },
  { t: "Pain-aware", d: "Log how your hip, knee or back feels in a tap. Cairn keeps training inside what your body says it can handle." },
  { t: "Log in a few taps", d: "Done - log it, how it felt, any pain. Your history turns into a picture of where you've been, by activity, week and year." },
  { t: "A coach that remembers", d: "Ask anything. It knows your plan, your log and your goals, and keeps topics organized so you can pick up where you left off." },
];

export default function Welcome() {
  return (
    <>
      <section className="hero">
        <h1>Every session adds a stone.</h1>
        <p>Cairn is a workout log and coach for people who train to do something outside - ski, surf, ride, run, climb. Look back and see the route; look ahead and know what's next.</p>
        <div className="row">
          <Link href="/login?mode=signup" className="pill primary big">Create an account</Link>
          <Link href="/browse" className="pill big">Browse workouts</Link>
          <Link href="/find" className="pill big">Find me a workout</Link>
        </div>
        <span className="note">No account needed to look around. Plans, pain tracking and the coach need one, and accounts are coming soon.</span>
      </section>
      <section className="points">
        {POINTS.map((p) => (
          <div key={p.t} className="card"><h2 className="m0">{p.t}</h2><p className="m0">{p.d}</p></div>
        ))}
      </section>
    </>
  );
}
