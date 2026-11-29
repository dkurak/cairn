import Link from "next/link";
import Logo from "@/components/Logo";

// What a signed-out visitor sees: browse and find workouts, no account needed. Anything personal asks you to sign in.
export default function GuestLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="guest">
      <header className="guesthead">
        <Link href="/welcome" className="guestbrand"><Logo /><span className="brand">Cairn</span></Link>
        <nav aria-label="Browse">
          <Link href="/browse">Workouts</Link>
          <Link href="/find">Find a workout</Link>
        </nav>
        <span className="row nowrap gap-6">
          <Link href="/login" className="pill">Sign in</Link>
          <Link href="/login?mode=signup" className="pill primary">Create account</Link>
        </span>
      </header>
      <main className="guestmain">{children}</main>
      <footer className="guestfoot">Cairn - every session adds a stone, and you can look back at the route.</footer>
    </div>
  );
}
