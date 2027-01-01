import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserFromRequest } from "@/lib/auth";
import { logErrorEvent, saveHyroxSession } from "@/lib/supabase";

import {
  checkRateLimit,
  csrfBlockResponse,
  getClientIp,
  isSameOriginRequest,
  rateLimitResponse,
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SessionSchema = z.object({
  stationId: z.string().min(1).max(60),
  stationName: z.string().min(1).max(100),
  source: z.enum(["camera", "video"]),
  durationSec: z.number().min(0).max(36000),
  totalReps: z.number().min(0).max(2000),
  cleanReps: z.number().min(0).max(2000),
  riskReps: z.number().min(0).max(2000),
  estimatedPenaltySec: z.number().min(0).max(36000),
  efficiencyTips: z.array(z.string().max(300)).max(8).optional(),
  topIssues: z
    .array(
      z.object({
        faultCode: z.string().max(60),
        count: z.number().min(0),
        fix: z.string().max(400),
      }),
    )
    .max(8)
    .optional(),
  deviceType: z.string().max(40).nullable().optional(),
  deviceId: z.string().max(80).nullable().optional(),
  repPaceRpm: z.number().min(0).max(300).nullable().optional(),
  trackedFrames: z.number().min(0).max(100000).nullable().optional(),
});

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return csrfBlockResponse();
  const rl = checkRateLimit("sessions-post", getClientIp(request), 60, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  try {
    const body = await request.json();
    const parsed = SessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid session payload." }, { status: 400 });
    }

    const { user } = await getUserFromRequest(request);
    const saved = await saveHyroxSession({
      ...parsed.data,
      userId: user?.id ?? null,
      username: user?.username ?? null,
      deviceId: parsed.data.deviceId ?? null,
    });
    return NextResponse.json({ ok: true, id: saved.id, storage: saved.storage });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save session.";
    await logErrorEvent({ source: "server", errorCode: "SESSION_SAVE_ERROR", message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
