"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Which "Continue with ..." buttons to show: set NEXT_PUBLIC_AUTH_PROVIDERS=google,apple once the provider is switched on in Supabase.
const PROVIDERS = (process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "").split(",").map((x) => x.trim()).filter(Boolean) as ("google" | "apple")[];
const LABEL = { google: "Continue with Google", apple: "Continue with Apple" } as const;

// Sign-ups stay closed until NEXT_PUBLIC_SIGNUPS_OPEN=1 (also switch "Allow new users to sign up" on in Supabase, or the API still accepts them).
const SIGNUPS_OPEN = process.env.NEXT_PUBLIC_SIGNUPS_OPEN === "1";

const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") ? n : "/");

export default function Login() {
  const [mode, setMode] = useState<"signin" | "signup" | "link" | "reset">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [msg, setMsg] = useState("");
  const [next, setNext] = useState("/");

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setNext(safeNext(q.get("next")));
    if (q.get("mode") === "signup") setMode("signup");
    if (q.get("error")) { setState("error"); setMsg("That link didn't work (it may have expired). Sign in below, or ask for a new one."); }
  }, []);

  const back = () => `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending"); setMsg("");
    const sb = createClient();
    const addr = email.trim();
    if (mode === "signin") {
      const { error } = await sb.auth.signInWithPassword({ email: addr, password });
      if (error) { setState("error"); setMsg(`That email and password didn't match. ${SIGNUPS_OPEN ? "New here? Create an account." : "Just invited? Open your invite link first to set a password."} Forgot it? Use the link below.`); }
      else location.assign(next);
    } else if (mode === "signup") {
      if (password.length < 8) { setState("error"); setMsg("Use at least 8 characters for the password."); return; }
      const { data, error } = await sb.auth.signUp({ email: addr, password, options: { data: { display_name: name.trim() }, emailRedirectTo: back() } });
      if (error) { setState("error"); setMsg(error.message); }
      else if (data.session) location.assign(next); // email confirmation is off: you're in
      else setState("sent");
    } else if (mode === "reset") {
      const { error } = await sb.auth.resetPasswordForEmail(addr, { redirectTo: `${location.origin}/auth/callback?next=/account` });
      if (error) { setState("error"); setMsg(error.message); } else setState("sent");
    } else {
      const { error } = await sb.auth.signInWithOtp({ email: addr, options: { emailRedirectTo: back() } });
      if (error) { setState("error"); setMsg(error.message); } else setState("sent");
    }
  }

  async function oauth(provider: "google" | "apple") {
    const { error } = await createClient().auth.signInWithOAuth({ provider, options: { redirectTo: back() } });
    if (error) { setState("error"); setMsg(error.message); }
  }

  const go = (m: typeof mode) => { setMode(m); setState("idle"); setMsg(""); };
  const title = mode === "signup" ? "Create your account" : mode === "reset" ? "Reset your password" : mode === "link" ? "Email me a link" : "Welcome back";

  return (
    <main className="login">
      <Link href="/welcome" className="loginbrand"><h1>Cairn</h1></Link>
      {mode === "signup" && !SIGNUPS_OPEN ? (
        <div className="card stack">
          <h2 className="m0">Coming soon</h2>
          <p className="m0">Cairn is being used by a small group while it gets built. Accounts for everyone are on the way. Been invited? Open your invite link to get in.</p>
          <p className="m0 note">In the meantime you can look around: browse the workouts, or answer three questions and we'll suggest one.</p>
          <div className="row"><Link href="/browse" className="pill primary">Browse workouts</Link><Link href="/find" className="pill">Find a workout</Link></div>
          <button type="button" className="link" onClick={() => go("signin")}>Already have an account? Sign in</button>
        </div>
      ) : state === "sent" ? (
        <div className="banner good">
          <strong>Check your email</strong>
          <span>{mode === "signup" ? "Tap the link to confirm your account and you're in." : mode === "reset" ? "Tap the link, then set a new password on your Profile page." : "Tap the link to sign in."}</span>
        </div>
      ) : (
        <form onSubmit={submit} className="card">
          <h2 className="m0">{title}</h2>
          {(mode === "signin" || mode === "signup") && PROVIDERS.map((pv) => (
            <button key={pv} type="button" className="oauth" onClick={() => void oauth(pv)}>{LABEL[pv]}</button>
          ))}
          {(mode === "signin" || mode === "signup") && PROVIDERS.length > 0 && <span className="or">or with email</span>}
          {mode === "signup" && (
            <>
              <label htmlFor="nm">First name</label>
              <input id="nm" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="What should we call you?" />
            </>
          )}
          <label htmlFor="email">Email</label>
          <input id="email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          {(mode === "signin" || mode === "signup") && (
            <>
              <label htmlFor="pw">Password</label>
              <input id="pw" type="password" required minLength={mode === "signup" ? 8 : undefined} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
            </>
          )}
          <button className="primary" disabled={state === "sending"}>
            {state === "sending" ? "One sec…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : mode === "reset" ? "Send reset link" : "Email me a sign-in link"}
          </button>
          {state === "error" && <span className="status" role="alert">{msg || "Couldn't do that. Try again."}</span>}
          <div className="loginlinks">
            {mode === "signin" && <>
              <button type="button" className="link" onClick={() => go("signup")}>New here? Create an account</button>
              <button type="button" className="link" onClick={() => go("reset")}>Forgot password?</button>
              <button type="button" className="link" onClick={() => go("link")}>Email me a link instead</button>
            </>}
            {mode === "signup" && <button type="button" className="link" onClick={() => go("signin")}>Already have an account? Sign in</button>}
            {(mode === "reset" || mode === "link") && <button type="button" className="link" onClick={() => go("signin")}>Back to sign in</button>}
            <Link href="/browse">Just looking? Browse the workouts</Link>
          </div>
        </form>
      )}
    </main>
  );
}
