import { NextResponse } from "next/server";
import { fetchAdminSnapshot, logErrorEvent } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = await fetchAdminSnapshot();
  return NextResponse.json(snapshot);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      source?: "client" | "server" | "camera" | "pose";
      severity?: "error" | "warning" | "info";
      errorCode?: string;
      message?: string;
      context?: Record<string, unknown>;
    };

    const result = await logErrorEvent({
      source: body.source ?? "client",
      severity: body.severity ?? "error",
      errorCode: body.errorCode ?? "CLIENT_ERROR",
      message: body.message ?? "Client error",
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
