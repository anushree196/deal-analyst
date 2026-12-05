// Browser client (anon key, public). Used only to send an upload to a signed URL.
import { createClient } from "@supabase/supabase-js";

export function supabaseBrowser() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
