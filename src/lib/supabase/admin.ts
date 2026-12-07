import { createClient as createSupabase } from "@supabase/supabase-js";

/** Service-role client: bypasses RLS. Server only, and only after checking the caller is the admin. Null when the key isn't set. */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createSupabase(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
