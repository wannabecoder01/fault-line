import { NextResponse } from "next/server";
import { USER_COOKIE_NAME, getUserCookieOptions } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(USER_COOKIE_NAME, "", getUserCookieOptions(0));
  return res;
}
