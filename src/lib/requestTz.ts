import { AsyncLocalStorage } from "node:async_hooks";
import { cookies } from "next/headers";
import { dateInTz, serverTz } from "./rules";

// The browser keeps its IANA time zone in the "tz" cookie (AppProvider). Server routes run inside withUserTz
// so todayISO() - and everything that defaults to it - uses the user's local date, not the server's UTC one.
const store = new AsyncLocalStorage<string | undefined>();
serverTz.get = () => store.getStore();

export async function withUserTz<T>(fn: () => Promise<T>): Promise<T> {
  let tz: string | undefined;
  try {
    const raw = (await cookies()).get("tz")?.value;
    tz = raw && dateInTz(decodeURIComponent(raw)) ? decodeURIComponent(raw) : undefined;
  } catch { /* no request scope */ }
  return store.run(tz, fn);
}
