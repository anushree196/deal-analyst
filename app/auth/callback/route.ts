import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext, TEAM_COOKIE } from "@/lib/teams";
import { ensureWorkspace, isDemoViewer } from "@/lib/workspace";

export const dynamic = "force-dynamic";

// The magic link lands here. Two shapes:
//  - ?token_hash=…&type=email  (email template points here; works in any browser)
//  - ?code=…                   (Supabase's default link; works in the browser that asked for it)
export async function GET(req: Request) {
  const url = new URL(req.url);
  const next = safeNext(url.searchParams.get("next"));
  const fail = (msg: string) => NextResponse.redirect(`${url.origin}/login?error=${encodeURIComponent(msg)}&next=${encodeURIComponent(next)}`, 303);

  const supabase = await supabaseServer();
  const tokenHash = url.searchParams.get("token_hash");
  const code = url.searchParams.get("code");
  const { error } = tokenHash
    ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type: (url.searchParams.get("type") ?? "email") as EmailOtpType })
    : code
      ? await supabase.auth.exchangeCodeForSession(code)
      : { error: new Error("missing token") };
  if (error) {
    console.error("auth callback:", error.message);
    return fail(code ? "That link has expired or was opened in a different browser. Ask for a new one here." : "That link has expired or was already used. Ask for a new one.");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Sign-in failed. Ask for a new link.");
  if (!isDemoViewer(user.email)) await ensureWorkspace(supabase, supabaseAdmin(), user.id);
  // Land in your own workspace, not whichever was active for the previous account.
  (await cookies()).delete(TEAM_COOKIE);
  return NextResponse.redirect(`${url.origin}${next}`, 303);
}
