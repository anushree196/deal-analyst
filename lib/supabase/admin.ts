// Service-role client: bypasses RLS. Server code only, and only where it's needed
// (cache, quotas, pipeline writes on behalf of a checked user).
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireEnv } from "../env";

let admin: SupabaseClient | undefined;

export function supabaseAdmin(): SupabaseClient {
  if (!admin) {
    admin = createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}
