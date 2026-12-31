import { NextResponse } from "next/server";
import {
  USER_COOKIE_NAME,
  getUserCookieOptions,
  getUserFromRequest,
} from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { user, refreshedCookie } = await getUserFromRequest(request);
  const res = NextResponse.json(
    { user },
    { headers: { "Cache-Control": "no-store" } },
  );
  if (refreshedCookie) {
    res.cookies.set(
      USER_COOKIE_NAME,
      refreshedCookie,
      getUserCookieOptions(60 * 60 * 24 * 7),
    );
  }
  return res;
}
