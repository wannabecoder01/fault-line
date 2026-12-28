import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ADMIN_COOKIE_NAME,
  createSessionToken,
  getAdminCookieOptions,
  isAdminConfigured,
  isAdminRequestAuthenticated,
  verifyAdminPassword,
} from "@/lib/admin-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LoginSchema = z.object({
  password: z.string().min(1).max(256),
});

export async function GET(request: Request) {
  const configured = isAdminConfigured();
  const authenticated = configured && isAdminRequestAuthenticated(request);
  return NextResponse.json(
    { configured, authenticated },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!isAdminConfigured()) {
    return NextResponse.json(
      { error: "ADMIN_DASHBOARD_KEY is not configured yet." },
      { status: 503 },
    );
  }

  try {
    const body = await request.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Enter your admin password." },
        { status: 400 },
      );
    }

    if (!verifyAdminPassword(parsed.data.password)) {
      return NextResponse.json(
        { error: "Incorrect password." },
        { status: 401 },
      );
    }

    const token = createSessionToken();
    const res = NextResponse.json({ ok: true });
    res.cookies.set(
      ADMIN_COOKIE_NAME,
      token,
      getAdminCookieOptions(60 * 60 * 24 * 7),
    );
    return res;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE_NAME, "", getAdminCookieOptions(0));
  return res;
}
