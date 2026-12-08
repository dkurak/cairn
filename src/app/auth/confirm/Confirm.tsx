"use client";
import Link from "next/link";
import type { EmailOtpType } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Tap to use a one-time link. Invites (invite=1) then get a "pick a password" step, so they can come back on any device. */
export default function Confirm({ tokenHash, type, next, invite }: { tokenHash: string; type: string; next: string; invite: boolean }) {
  const [step, setStep] = useState<"tap" | "password" | "dead">(tokenHash && type ? "tap" : "dead");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // a reload on the password step: the link is used, but they're signed in
  useEffect(() => {
    if (tokenHash || !invite) return;
    void createClient().auth.getUser().then(({ data }) => {
      if (data.user) { setEmail(data.user.email ?? ""); setStep("password"); }
    });
  }, [tokenHash, invite]);

  async function open() {
    setBusy(true); setMsg("");
    const { data, error } = await createClient().auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
    if (error) {
      setBusy(false);
      // 4xx = the link itself is no good; anything else (no signal, server trouble) is worth another tap
      if (error.status && error.status >= 400 && error.status < 500 && error.status !== 429) setStep("dead");
      else setMsg("Couldn't reach Cairn. Try again.");
      return;
    }
    if (!invite) return location.replace(next);
    setBusy(false);
    setEmail(data.user?.email ?? "");
    setStep("password");
    history.replaceState(null, "", `/auth/confirm?invite=1&next=${encodeURIComponent(next)}`); // drop the used token
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setMsg("Use at least 8 characters.");
    setBusy(true); setMsg("");
    const { error } = await createClient().auth.updateUser({ password: pw });
    if (error) { setBusy(false); return setMsg(error.message); }
    location.replace(next);
  }

  return (
    <main className="login">
      <h1>Cairn</h1>
      {step === "tap" && (
        <div className="card stack">
          <h2 className="m0">{invite ? "You're invited" : "Sign in"}</h2>
          <p className="m0">{invite ? "Your account is ready. Tap below to get started." : "Tap below to finish signing in."}</p>
          <button className="primary" disabled={busy} onClick={() => void open()}>{busy ? "One sec…" : invite ? "Get started" : "Sign in"}</button>
          {msg && <span className="status" role="alert">{msg}</span>}
        </div>
      )}
      {step === "password" && (
        <form className="card" onSubmit={savePassword}>
          <h2 className="m0">Pick a password</h2>
          <p className="m0 note">You're in. A password lets you sign back in on any device.</p>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="username" readOnly value={email} />
          <label htmlFor="pw">Password</label>
          <input id="pw" type="password" autoComplete="new-password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="primary" disabled={busy}>{busy ? "One sec…" : "Save and go"}</button>
          {msg && <span className="status" role="alert">{msg}</span>}
          <button type="button" className="link" onClick={() => location.replace(next)}>Skip for now</button>
        </form>
      )}
      {step === "dead" && (
        <div className="card stack">
          <h2 className="m0">This link is done</h2>
          <p className="m0">Links work once and expire after about an hour. Ask whoever invited you for a new one.</p>
          <Link href="/login">Already set a password? Sign in</Link>
        </div>
      )}
    </main>
  );
}
