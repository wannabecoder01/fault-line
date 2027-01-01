import { NextResponse } from "next/server";
import { z } from "zod";
import {
  USER_COOKIE_NAME,
  encodeSessionCookie,
  getUserCookieOptions,
} from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

import {
  RESERVED_USERNAMES,
  checkRateLimit,
  csrfBlockResponse,
  getClientIp,
  isSameOriginRequest,
  rateLimitResponse,
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SignupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "Username must be at least 3 characters.")
    .max(24, "Username must be 24 characters or fewer.")
    .regex(
      /^[a-zA-Z0-9_.-]+$/,
      "Username can only use letters, numbers, dots, underscores, or dashes.",
    ),
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
});

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return csrfBlockResponse();
  const rl = checkRateLimit("auth-signup", getClientIp(request), 5, 15 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(
      rl.retryAfterSec,
      `Too many accounts created from this network. Wait ${rl.retryAfterSec}s.`,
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
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid signup details." },
        { status: 400 },
      );
    }

    const displayName = parsed.data.username;
    const username = displayName.toLowerCase();
    if (RESERVED_USERNAMES.has(username)) {
      return NextResponse.json(
        { error: "That username is reserved. Please choose another." },
        { status: 400 },
      );
    }
    const email = parsed.data.email.toLowerCase();
    const password = parsed.data.password;

    const [{ data: existingUser }, { data: existingEmail }] = await Promise.all([
      sb.from("user_profiles").select("id").eq("username", username).maybeSingle(),
      sb.from("user_profiles").select("id").eq("email", email).maybeSingle(),
    ]);

    if (existingUser) {
      return NextResponse.json(
        { error: "That username is already taken. Try another one." },
        { status: 409 },
      );
    }
    if (existingEmail) {
      return NextResponse.json(
        { error: "An account with that email already exists. Try signing in." },
        { status: 409 },
      );
    }

    // Create user with email_confirm: true so no email verification step is needed.
    const { data: created, error: createErr } = await sb.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { username, display_name: displayName },
    });

    if (createErr || !created?.user) {
      const msg = createErr?.message ?? "Could not create account.";
      const status = /already|exists|registered/i.test(msg) ? 409 : 400;
      return NextResponse.json({ error: msg }, { status });
    }

    const userId = created.user.id;
    const { error: profileErr } = await sb.from("user_profiles").insert({
      id: userId,
      username,
      display_name: displayName,
      email,
    });

    if (profileErr) {
      await sb.auth.admin.deleteUser(userId).catch(() => {});
      return NextResponse.json(
        { error: "Could not save username profile. Please try again." },
        { status: 500 },
      );
    }

    const { data: signedIn, error: signInErr } = await sb.auth.signInWithPassword({
      email,
      password,
    });

    const res = NextResponse.json({
      ok: true,
      user: { id: userId, username, displayName, email },
    });

    if (!signInErr && signedIn?.session) {
      res.cookies.set(
        USER_COOKIE_NAME,
        encodeSessionCookie(
          signedIn.session.access_token,
          signedIn.session.refresh_token,
        ),
        getUserCookieOptions(60 * 60 * 24 * 7),
      );
    }

    return res;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
