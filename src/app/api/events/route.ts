import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserFromRequest } from "@/lib/auth";
import {
  checkRateLimit,
  csrfBlockResponse,
  getClientIp,
  isSameOriginRequest,
  jsonByteSize,
  rateLimitResponse,
} from "@/lib/security";
import { saveAnalyticsEvent } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EventSchema = z.object({
  eventName: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_.:-]+$/),
  sessionId: z.string().max(100).nullable().optional(),
  deviceId: z.string().max(80).nullable().optional(),
  pagePath: z.string().max(160).optional(),
  stationId: z.string().max(60).nullable().optional(),
  deviceType: z.string().max(60).nullable().optional(),
  properties: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return csrfBlockResponse();
  const rl = checkRateLimit("events-post", getClientIp(request), 120, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  try {
    const raw = await request.json();
    const parsed = EventSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: "Invalid event payload." }, { status: 400 });
    }
    const properties = parsed.data.properties ?? {};
    if (jsonByteSize(properties) > 2048) {
      return NextResponse.json({ ok: false, error: "Event payload too large." }, { status: 413 });
    }

    const { user } = await getUserFromRequest(request);
    const res = await saveAnalyticsEvent({
      eventName: parsed.data.eventName,
      sessionId: parsed.data.sessionId ?? null,
      deviceId: parsed.data.deviceId ?? null,
      pagePath: parsed.data.pagePath ?? "/",
      stationId: parsed.data.stationId ?? null,
      deviceType: parsed.data.deviceType ?? null,
      properties,
      userId: user?.id ?? null,
      username: user?.username ?? null,
    });

    return NextResponse.json({ ok: true, storage: res.storage });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
