import { NextResponse } from "next/server";
import { z } from "zod";
import {
  USER_COOKIE_NAME,
  encodeSessionCookie,
  getUserCookieOptions,
  lookupEmailByIdentifier,
} from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

import {
  checkRateLimit,
  clearRateLimit,
  csrfBlockResponse,
  getClientIp,
  isSameOriginRequest,
  rateLimitResponse,
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LoginSchema = z.object({
  identifier: z.string().trim().min(1, "Enter your username or email.").max(120),
  password: z.string().min(1, "Enter your password.").max(128),
});

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return csrfBlockResponse();
  const ip = getClientIp(request);
  const rl = checkRateLimit("auth-login", ip, 10, 10 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(
      rl.retryAfterSec,
      `Too many sign-in attempts. Try again in ${rl.retryAfterSec}s.`,
    );
  }

  const sb = getSupabaseAdmin();
  if (!sb) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503 },
    );
  }

  try {
    const body = await request.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Enter your login details." },
        { status: 400 },
      );
    }

    const email = await lookupEmailByIdentifier(parsed.data.identifier);
    if (!email) {
      return NextResponse.json(
        { error: "Incorrect username/email or password." },
        { status: 401 },
      );
    }

    const { data, error } = await sb.auth.signInWithPassword({
      email,
      password: parsed.data.password,
    });

    if (error || !data?.session || !data.user) {
      return NextResponse.json(
        { error: "Incorrect username/email or password." },
        { status: 401 },
      );
    }

    const { data: profile } = await sb
      .from("user_profiles")
      .select("id, username, display_name, email")
      .eq("id", data.user.id)
      .maybeSingle();

    const username =
      (profile?.username as string | undefined) ??
      String(data.user.user_metadata?.username ?? email.split("@")[0]).toLowerCase();
    const displayName =
      (profile?.display_name as string | undefined) ??
      String(data.user.user_metadata?.display_name ?? username);

    clearRateLimit("auth-login", ip);
    const res = NextResponse.json({
      ok: true,
      user: { id: data.user.id, username, displayName, email },
    });

    res.cookies.set(
      USER_COOKIE_NAME,
      encodeSessionCookie(data.session.access_token, data.session.refresh_token),
      getUserCookieOptions(60 * 60 * 24 * 7),
    );
    return res;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
