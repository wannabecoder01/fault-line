import { NextResponse } from "next/server";
import { getActiveCoachConfig } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = await getActiveCoachConfig();
  return NextResponse.json(cfg, {
    headers: { "Cache-Control": "no-store" },
  });
}
