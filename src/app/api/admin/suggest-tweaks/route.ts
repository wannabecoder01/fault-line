import { NextResponse } from "next/server";
import {
  isAdminConfigured,
  isAdminRequestAuthenticated,
} from "@/lib/admin-auth";
import {
  diffCoachThresholds,
  mergeCoachThresholds,
} from "@/lib/coach-thresholds";
import {
  fetchAdminSnapshot,
  getActiveCoachConfig,
} from "@/lib/supabase";

import {
  checkRateLimit,
  csrfBlockResponse,
  getClientIp,
  isSameOriginRequest,
  rateLimitResponse,
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return csrfBlockResponse();
  if (!isAdminConfigured()) {
    return NextResponse.json({ error: "Admin key not configured." }, { status: 503 });
  }
  if (!isAdminRequestAuthenticated(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit("admin-ai-suggest", getClientIp(request), 10, 5 * 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  const body = (await request.json().catch(() => ({}))) as {
    provider?: "auto" | "gemini" | "anthropic";
    focusNote?: string;
  };

  const geminiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  const anthropicKey = (process.env.ANTHROPIC_API_KEY ?? "").trim();

  const chosenProvider =
    body.provider === "anthropic"
      ? "anthropic"
      : body.provider === "gemini"
        ? "gemini"
        : geminiKey
          ? "gemini"
          : anthropicKey
            ? "anthropic"
            : null;

  if (!chosenProvider) {
    return NextResponse.json(
      {
        error:
          "No AI API key configured. Add GEMINI_API_KEY (or ANTHROPIC_API_KEY) to .env.local / Vercel Environment Variables.",
      },
      { status: 503 },
    );
  }
  if (chosenProvider === "gemini" && !geminiKey) {
    return NextResponse.json({ error: "GEMINI_API_KEY is not set." }, { status: 503 });
  }
  if (chosenProvider === "anthropic" && !anthropicKey) {
    return NextResponse.json({ error: "ANTHROPIC_API_KEY is not set." }, { status: 503 });
  }

  const [active, snapshot] = await Promise.all([
    getActiveCoachConfig(),
    fetchAdminSnapshot(),
  ]);

  const recentFeedback = snapshot.feedback.slice(0, 60).map((f) => ({
    station: f.station_id,
    rating: f.rating,
    tags: f.reason_tags,
    note: f.note,
    user: f.username ?? "guest",
  }));

  const recentSessions = snapshot.sessions.slice(0, 60).map((s) => ({
    station: s.station_id,
    source: s.source,
    durationSec: s.duration_sec,
    totalReps: s.total_reps,
    cleanReps: s.clean_reps,
    riskReps: s.risk_reps,
    penaltySec: s.estimated_penalty_sec,
    topIssues: (s.top_issues ?? []).map((i) => ({ code: i.faultCode, count: i.count })),
    device: s.device_type,
  }));

  const prompt = `You are a HYROX computer-vision tuning assistant for Fault Line (on-device MediaPipe BlazePose + deterministic angle/ratio thresholds).
Review the current thresholds, athlete feedback, and recent session summaries.
Propose conservative, justified threshold tweaks ONLY where the data clearly shows false alarms, missed faults, or missed reps.
Keep numbers realistic for real phone camera angles (avoid extreme jumps). Do NOT invent new keys.

Current thresholds (JSON):
${JSON.stringify(active.thresholds, null, 2)}

Recent feedback (latest ${recentFeedback.length}):
${JSON.stringify(recentFeedback, null, 2)}

Recent sessions (latest ${recentSessions.length}):
${JSON.stringify(recentSessions, null, 2)}

Admin focus note: ${body.focusNote?.trim() || "Balance accuracy and fairness across all 8 stations."}

Return ONLY valid JSON matching this exact shape (no markdown fences):
{
  "changeSummary": "1 concise sentence explaining the proposed tweak",
  "rationale": "2-4 plain-English sentences referencing the actual feedback/session patterns",
  "stationNotes": ["optional short bullet per station that needs attention"],
  "thresholds": { /* full thresholds object with your small targeted tweaks, unchanged keys preserved */ }
}`;

  try {
    let rawText = "";
    let usedModel = "";

    if (chosenProvider === "gemini") {
      usedModel = (process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite").trim();
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(usedModel)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": geminiKey,
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: "application/json",
            },
          }),
        },
      );
      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        return NextResponse.json(
          { error: `Gemini request failed (${resp.status}): ${errText.slice(0, 200)}` },
          { status: 502 },
        );
      }
      const data = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    } else {
      usedModel = (process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-20250514").trim();
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": anthropicKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: usedModel,
          max_tokens: 1500,
          temperature: 0.2,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        return NextResponse.json(
          { error: `Anthropic request failed (${resp.status}): ${errText.slice(0, 200)}` },
          { status: 502 },
        );
      }
      const data = (await resp.json()) as {
        content?: Array<{ type: string; text?: string }>;
      };
      rawText = data.content?.find((c) => c.type === "text")?.text ?? "";
    }

    const parsedJson = extractJsonObject(rawText);
    if (!parsedJson || !parsedJson.thresholds) {
      return NextResponse.json(
        { error: "AI did not return valid JSON threshold suggestions." },
        { status: 502 },
      );
    }

    const proposedThresholds = mergeCoachThresholds(parsedJson.thresholds);
    const diffs = diffCoachThresholds(active.thresholds, proposedThresholds);

    return NextResponse.json({
      provider: chosenProvider,
      model: usedModel,
      currentVersion: active.version,
      changeSummary:
        typeof parsedJson.changeSummary === "string"
          ? parsedJson.changeSummary
          : "AI-suggested threshold adjustments",
      rationale:
        typeof parsedJson.rationale === "string"
          ? parsedJson.rationale
          : "Generated from recent logs and athlete feedback.",
      stationNotes: Array.isArray(parsedJson.stationNotes)
        ? parsedJson.stationNotes.slice(0, 8).map(String)
        : [],
      currentThresholds: active.thresholds,
      proposedThresholds,
      diffs,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI analysis failed." },
      { status: 500 },
    );
  }
}
