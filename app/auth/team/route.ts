import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getUserContext } from "@/lib/access";
import { TEAM_COOKIE } from "@/lib/teams";

export const dynamic = "force-dynamic";

// Switch the active workspace (only to a team the user belongs to).
export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  const ctx = await getUserContext();
  if (!ctx) return NextResponse.redirect(`${origin}/login`, 303);
  const id = String((await req.formData()).get("team") ?? "");
  if (ctx.teams.some((t) => t.id === id)) {
    (await cookies()).set(TEAM_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/", maxAge: 60 * 60 * 24 * 365 });
  }
  return NextResponse.redirect(`${origin}/deals`, 303);
}
