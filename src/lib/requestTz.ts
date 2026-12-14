import { AsyncLocalStorage } from "node:async_hooks";
import { cookies } from "next/headers";
import { createClient } from "./supabase/server";
import { dateInTz, userTz } from "./rules";

// Server routes run inside withUserTz so todayISO() - and everything that defaults to it - is the user's local day,
// not the server's UTC one: the Profile's time zone (migration 0018), else the browser's zone from the "tz" cookie
// (set by AppProvider).
const store = new AsyncLocalStorage<string | undefined>();
userTz.get = () => store.getStore();

const valid = (tz: string | null | undefined) => (tz && dateInTz(tz) ? tz : undefined);

export async function withUserTz<T>(fn: () => Promise<T>): Promise<T> {
  let tz: string | undefined;
  try {
    const sb = await createClient();
    const { data: claims } = await sb.auth.getClaims();
    const uid = claims?.claims?.sub;
    if (uid) {
      const { data, error } = await sb.from("profiles").select("time_zone").eq("id", uid).single();
      if (!error) tz = valid(data?.time_zone as string | null);
    }
  } catch { /* no column yet or no session: use the browser's */ }
  if (!tz) {
    try {
      const raw = (await cookies()).get("tz")?.value;
      tz = valid(raw ? decodeURIComponent(raw) : undefined);
    } catch { /* no request scope */ }
  }
  return store.run(tz, fn);
}
