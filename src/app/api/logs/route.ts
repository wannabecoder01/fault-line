import { NextResponse } from "next/server";
import {
  isAdminConfigured,
  isAdminRequestAuthenticated,
} from "@/lib/admin-auth";
import { getUserFromRequest } from "@/lib/auth";
import { fetchAdminSnapshot, logErrorEvent } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  try {
    const body = (await request.json()) as {
      source?: "client" | "server" | "camera" | "pose";
      severity?: "error" | "warning" | "info";
      errorCode?: string;
      message?: string;
      deviceId?: string | null;
      context?: Record<string, unknown>;
    };

    const { user } = await getUserFromRequest(request);
    const result = await logErrorEvent({
      source: body.source ?? "client",
      severity: body.severity ?? "error",
      errorCode: body.errorCode ?? "CLIENT_ERROR",
      message: body.message ?? "Client error",
      userId: user?.id ?? null,
      username: user?.username ?? null,
      deviceId: body.deviceId ?? null,
      context: {
        ...body.context,
        userAgent: request.headers.get("user-agent") ?? "unknown",
      },
    });

    return NextResponse.json({ ok: true, storage: result.storage });
  } catch (err) {
    console.error("[/api/logs POST]", err);
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
