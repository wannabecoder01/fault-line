import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isAdminConfigured,
  isAdminRequestAuthenticated,
} from "@/lib/admin-auth";
import { getUserFromRequest } from "@/lib/auth";
import {
  checkRateLimit,
  csrfBlockResponse,
  getClientIp,
  isSameOriginRequest,
  jsonByteSize,
  rateLimitResponse,
} from "@/lib/security";
import { fetchAdminSnapshot, logErrorEvent } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ClientErrorSchema = z.object({
  source: z.enum(["client", "server", "camera", "pose"]).optional(),
  severity: z.enum(["error", "warning", "info"]).optional(),
  errorCode: z.string().max(80).optional(),
  message: z.string().min(1).max(1500),
  deviceId: z.string().max(80).nullable().optional(),
  context: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(request: Request) {
  if (!isAdminConfigured()) {
    return NextResponse.json(
      { error: "ADMIN_DASHBOARD_KEY is not configured." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!isAdminRequestAuthenticated(request)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const snapshot = await fetchAdminSnapshot();
  return NextResponse.json(snapshot, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return csrfBlockResponse();
  const rl = checkRateLimit("logs-post", getClientIp(request), 30, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  try {
    const raw = await request.json();
    const parsed = ClientErrorSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid error payload." }, { status: 400 });
    }
    const ctx = parsed.data.context ?? {};
    if (jsonByteSize(ctx) > 4096) {
      return NextResponse.json({ ok: false, error: "Error context too large." }, { status: 413 });
    }

    const { user } = await getUserFromRequest(request);
    const result = await logErrorEvent({
      source: parsed.data.source ?? "client",
      severity: parsed.data.severity ?? "error",
      errorCode: parsed.data.errorCode ?? "CLIENT_ERROR",
      message: parsed.data.message,
      userId: user?.id ?? null,
      username: user?.username ?? null,
      deviceId: parsed.data.deviceId ?? null,
      context: {
        ...ctx,
        userAgent: (request.headers.get("user-agent") ?? "unknown").slice(0, 240),
      },
    });

    return NextResponse.json({ ok: true, storage: result.storage });
  } catch (err) {
    console.error("[/api/logs POST]", err);
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
