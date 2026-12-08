import type { Metadata } from "next";
import Confirm from "./Confirm";

export const metadata: Metadata = { title: "Welcome to Cairn", robots: { index: false }, referrer: "no-referrer" };

// One-time links (invite, sign-in) open here. Loading the page must NOT use the link up: message apps load links to
// draw their preview. Only the button in Confirm does.
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const one = (k: string) => (typeof q[k] === "string" ? q[k] : "");
  const next = one("next");
  return (
    <Confirm
      tokenHash={one("token_hash")}
      type={one("type")}
      next={next.startsWith("/") && !next.startsWith("//") ? next : "/"}
      invite={one("invite") === "1"}
    />
  );
}
