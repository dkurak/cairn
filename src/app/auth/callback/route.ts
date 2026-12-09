import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Magic links land here. Two shapes are supported:
//  - ?token_hash=...&type=magiclink  works from any browser/device. Passed on to /auth/confirm, which waits for a tap:
//                                    verifying it here let iMessage's link preview use up the link
//  - ?code=...                       PKCE: only works in the browser that asked for the link
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next");
  const dest = `${origin}${nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/"}`;

  if (tokenHash) return NextResponse.redirect(`${origin}/auth/confirm?${searchParams}`);
  if (code) {
    const sb = await createClient();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(dest);
  }
  return NextResponse.redirect(`${origin}/login?error=link`);
}
