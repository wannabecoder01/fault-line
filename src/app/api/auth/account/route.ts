import { NextResponse } from "next/server";
import {
  USER_COOKIE_NAME,
  getUserCookieOptions,
  getUserFromRequest,
} from "@/lib/auth";
import {
  checkRateLimit,
  csrfBlockResponse,
  getClientIp,
  isSameOriginRequest,
  rateLimitResponse,
} from "@/lib/security";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) return csrfBlockResponse();
  const rl = checkRateLimit("auth-delete", getClientIp(request), 5, 15 * 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  const { user } = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const sb = getSupabaseAdmin();
  if (!sb) {
    return NextResponse.json({ error: "Database not configured." }, { status: 503 });
  }

  try {
    // Remove all user-linked records across every table before deleting auth user.
    await Promise.all([
      sb.from("hyrox_sessions").delete().eq("user_id", user.id),
      sb.from("hyrox_feedback").delete().eq("user_id", user.id),
      sb.from("analytics_events").delete().eq("user_id", user.id),
      sb.from("error_logs").delete().eq("user_id", user.id),
    ]);
    await sb.from("user_profiles").delete().eq("id", user.id);

    const { error: delErr } = await sb.auth.admin.deleteUser(user.id);
    if (delErr) {
      return NextResponse.json(
        { error: "Could not remove account. Please try again." },
        { status: 500 },
      );
    }

    const res = NextResponse.json({ ok: true });
    res.cookies.set(USER_COOKIE_NAME, "", getUserCookieOptions(0));
    return res;
  } catch {
    return NextResponse.json(
      { error: "Failed to delete account." },
      { status: 500 },
    );
  }
}
