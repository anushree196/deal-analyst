import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { TEAM_COOKIE } from "@/lib/teams";
import { demoSignInToken } from "@/lib/workspace";

export const dynamic = "force-dynamic";

// "Try the demo": signs in as the shared read-only demo account (no email, no password).
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  try {
    const tokenHash = await demoSignInToken(supabaseAdmin());
    const supabase = await supabaseServer();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
    if (error) throw new Error(error.message);
    (await cookies()).delete(TEAM_COOKIE);
    return NextResponse.redirect(`${origin}/deals`, 303);
  } catch (e) {
    console.error("demo sign-in:", (e as Error).message);
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent("The demo is unavailable right now. Try again shortly.")}`, 303);
  }
}
