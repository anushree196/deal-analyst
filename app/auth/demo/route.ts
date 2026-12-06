import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { TEAM_COOKIE } from "@/lib/teams";
import { demoPassword, demoViewerEmail, enforceDemoViewer, ensureDemoAccount } from "@/lib/workspace";

export const dynamic = "force-dynamic";

// "Try the demo": signs in as the shared read-only demo account. The password never leaves the
// server, so visitors need no email and no password.
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  try {
    const supabase = await supabaseServer();
    const creds = { email: demoViewerEmail(), password: demoPassword() };
    let { data, error } = await supabase.auth.signInWithPassword(creds);
    if (error) {
      // First use, or the account predates password sign-in: create it / set the password.
      await ensureDemoAccount(supabaseAdmin());
      ({ data, error } = await supabase.auth.signInWithPassword(creds));
    }
    if (error || !data.user) throw new Error(error?.message ?? "no user");
    await enforceDemoViewer(supabaseAdmin(), data.user.id);
    (await cookies()).delete(TEAM_COOKIE);
    return NextResponse.redirect(`${origin}/deals`, 303);
  } catch (e) {
    console.error("demo sign-in:", (e as Error).message);
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent("The demo is unavailable right now. Try again shortly.")}`, 303);
  }
}
