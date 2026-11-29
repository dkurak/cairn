import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Magic links land here. Two shapes are supported:
//  - ?token_hash=...&type=magiclink  works from any browser/device (e.g. a phone's mail app)
//  - ?code=...                       PKCE: only works in the browser that asked for the link
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next");
  const dest = `${origin}${nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/"}`;
  const sb = await createClient();

  if (tokenHash && type) {
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(dest);
  } else if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(dest);
  }
  return NextResponse.redirect(`${origin}/login?error=link`);
}
