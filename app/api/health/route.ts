import { NextResponse } from "next/server";
import { runHealthChecks } from "@/lib/health";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET() {
  const result = await runHealthChecks();
  return NextResponse.json(
    { ...result, time: new Date().toISOString() },
    { status: result.ok ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}
