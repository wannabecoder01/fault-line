import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { saveAnalyticsEvent } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      eventName?: string;
      sessionId?: string | null;
      deviceId?: string | null;
      pagePath?: string;
      stationId?: string | null;
      deviceType?: string | null;
      properties?: Record<string, unknown>;
    };

    if (!body.eventName) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const { user } = await getUserFromRequest(request);
    const res = await saveAnalyticsEvent({
      eventName: body.eventName,
      sessionId: body.sessionId ?? null,
      deviceId: body.deviceId ?? null,
      pagePath: body.pagePath ?? "/",
      stationId: body.stationId ?? null,
      deviceType: body.deviceType ?? null,
      properties: body.properties ?? {},
      userId: user?.id ?? null,
      username: user?.username ?? null,
    });

    return NextResponse.json({ ok: true, storage: res.storage });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
