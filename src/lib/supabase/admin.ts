import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "@/lib/supabase/env";

/** Auth admin API. Null until SUPABASE_SERVICE_ROLE_KEY is set. Server only. */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !supabaseUrl()) return null;
  return createClient(supabaseUrl(), key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export const SERVICE_ROLE_HINT =
  "Add SUPABASE_SERVICE_ROLE_KEY to .env.local. It is the service_role secret under Supabase → Project Settings → API. Restart the app after saving it.";
