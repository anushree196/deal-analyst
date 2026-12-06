import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { TEAM_COOKIE } from "@/lib/teams";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const supabase = await supabaseServer();
  await supabase.auth.signOut({ scope: "local" });
  (await cookies()).delete(TEAM_COOKIE);
  return NextResponse.redirect(`${new URL(req.url).origin}/`, 303);
}
