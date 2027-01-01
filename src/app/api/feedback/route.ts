import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserFromRequest } from "@/lib/auth";
import { logErrorEvent, saveHyroxFeedback } from "@/lib/supabase";

import {
  checkRateLimit,
  csrfBlockResponse,
  getClientIp,
  isSameOriginRequest,
  rateLimitResponse,
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FeedbackSchema = z.object({
  sessionRef: z.string().max(120).nullable().optional(),
  stationId: z.string().min(1).max(60),
  stationName: z.string().min(1).max(100),
  rating: z.enum(["good", "bad"]),
  reasonTags: z.array(z.string().max(40)).max(8).optional(),
  note: z.string().max(600).nullable().optional(),
  deviceId: z.string().max(80).nullable().optional(),
});

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return csrfBlockResponse();
  const rl = checkRateLimit("feedback-post", getClientIp(request), 30, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  try {
    const body = await request.json();
    const parsed = FeedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid feedback payload." }, { status: 400 });
    }

    const { user } = await getUserFromRequest(request);
    const saved = await saveHyroxFeedback({
      ...parsed.data,
      userId: user?.id ?? null,
      username: user?.username ?? null,
      deviceId: parsed.data.deviceId ?? null,
    });
    return NextResponse.json({ ok: true, id: saved.entry.id, storage: saved.storage });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save feedback.";
    await logErrorEvent({ source: "server", errorCode: "FEEDBACK_SAVE_ERROR", message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
