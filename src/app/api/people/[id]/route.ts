import { NextResponse, type NextRequest } from "next/server";
import { adminOnly, dayParam, loadPerson } from "@/lib/people";

// GET ?today=YYYY-MM-DD -> one person's training, read-only (admin only). What's in it: lib/people.ts.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const a = await adminOnly();
  if (a.error) return a.error;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Couldn't find them." }, { status: 404 });
  try {
    const view = await loadPerson(a.admin, id, dayParam(req.nextUrl.searchParams.get("today")));
    return view ? NextResponse.json(view) : NextResponse.json({ error: "Couldn't find them." }, { status: 404 });
  } catch (e) {
    console.error("person view failed", e);
    return NextResponse.json({ error: "Couldn't load them. Try again." }, { status: 500 });
  }
}
