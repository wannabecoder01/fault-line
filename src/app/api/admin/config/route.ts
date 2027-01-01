import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isAdminConfigured,
  isAdminRequestAuthenticated,
} from "@/lib/admin-auth";
import {
  CoachThresholdsSchema,
  DEFAULT_COACH_THRESHOLDS,
} from "@/lib/coach-thresholds";
import {
  clearCoachConfigCache,
  getActiveCoachConfig,
  getSupabaseAdmin,
} from "@/lib/supabase";

import {
  csrfBlockResponse,
  isSameOriginRequest,
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ApplySchema = z.object({
  action: z.enum(["apply", "rollback", "reset"]).default("apply"),
  thresholds: CoachThresholdsSchema.optional(),
  changeSummary: z.string().trim().min(1).max(400).optional(),
  versionId: z.string().uuid().optional(),
  createdBy: z.string().max(60).optional(),
});

function guard(request: Request) {
  if (!isAdminConfigured()) {
    return NextResponse.json({ error: "Admin key not configured." }, { status: 503 });
  }
  if (!isAdminRequestAuthenticated(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export async function GET(request: Request) {
  const blocked = guard(request);
  if (blocked) return blocked;

  const active = await getActiveCoachConfig();
  const sb = getSupabaseAdmin();
  let history: unknown[] = [];
  if (sb) {
    const { data } = await sb
      .from("coach_config")
      .select("id, version, created_at, created_by, change_summary, thresholds, is_active")
      .order("version", { ascending: false })
      .limit(20);
    history = data ?? [];
  }

  return NextResponse.json(
    { active, defaults: DEFAULT_COACH_THRESHOLDS, history },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return csrfBlockResponse();
  const blocked = guard(request);
  if (blocked) return blocked;

  const sb = getSupabaseAdmin();
  if (!sb) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });
  }

  try {
    const body = await request.json();
    const parsed = ApplySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid config payload." },
        { status: 400 },
      );
    }

    const { action, thresholds, changeSummary, versionId, createdBy } = parsed.data;

    if (action === "rollback") {
      if (!versionId) {
        return NextResponse.json({ error: "versionId is required." }, { status: 400 });
      }
      const { data: target, error: findErr } = await sb
        .from("coach_config")
        .select("id, version, thresholds")
        .eq("id", versionId)
        .maybeSingle();
      if (findErr || !target) {
        return NextResponse.json({ error: "Version not found." }, { status: 404 });
      }

      await sb.from("coach_config").update({ is_active: false }).eq("is_active", true);
      await sb.from("coach_config").update({ is_active: true }).eq("id", versionId);
      clearCoachConfigCache();
      return NextResponse.json({ ok: true, activeVersion: target.version });
    }

    const nextThresholds =
      action === "reset" ? DEFAULT_COACH_THRESHOLDS : thresholds;
    if (!nextThresholds) {
      return NextResponse.json({ error: "thresholds is required." }, { status: 400 });
    }

    await sb.from("coach_config").update({ is_active: false }).eq("is_active", true);
    const { data: inserted, error: insertErr } = await sb
      .from("coach_config")
      .insert({
        created_by: createdBy ?? "admin",
        change_summary:
          action === "reset"
            ? "Reset thresholds to code defaults"
            : changeSummary ?? "Approved threshold update",
        thresholds: nextThresholds,
        is_active: true,
      })
      .select("id, version, created_at, created_by, change_summary, thresholds, is_active")
      .single();

    if (insertErr || !inserted) {
      return NextResponse.json(
        { error: insertErr?.message ?? "Could not save config." },
        { status: 500 },
      );
    }

    clearCoachConfigCache();
    return NextResponse.json({ ok: true, active: inserted });
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
}
