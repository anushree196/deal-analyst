import { NextResponse } from "next/server";
import { z } from "zod";
import { safeNext } from "@/lib/teams";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const Email = z.string().trim().toLowerCase().email().max(254);

// Sends a magic link. The form posts here (no browser Supabase client: phones only talk to this site).
export async function POST(req: Request) {
  const form = await req.formData();
  const origin = new URL(req.url).origin;
  const next = safeNext(String(form.get("next") ?? ""));
  const back = (q: string) => NextResponse.redirect(`${origin}/login?${q}&next=${encodeURIComponent(next)}`, 303);

  const email = Email.safeParse(form.get("email"));
  if (!email.success) return back("error=" + encodeURIComponent("Enter a valid email address"));

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`, shouldCreateUser: true },
  });
  if (error) {
    const msg = error.status === 429 ? "Too many sign-in emails right now. Wait a minute and try again." : "Couldn't send the sign-in email. Try again shortly.";
    console.error("signInWithOtp:", error.message);
    return back("error=" + encodeURIComponent(msg));
  }
  return back("sent=1");
}
