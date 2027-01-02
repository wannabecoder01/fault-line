import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { HYROX_STATIONS, HYROX_STATION_MAP, type HyroxStationId } from "@/lib/hyrox-rules";
import { getSupabaseAdmin, type HyroxSessionRow } from "@/lib/supabase";

import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function computeStreakDays(isoDates: string[]): number {
  if (isoDates.length === 0) return 0;
  const days = new Set(isoDates.map((d) => d.slice(0, 10)));
  let streak = 0;
  const cursor = new Date();
  // Allow streak to continue if user trained today OR yesterday
  const todayStr = cursor.toISOString().slice(0, 10);
  if (!days.has(todayStr)) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  while (days.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

function sessionQualityScore(s: HyroxSessionRow): number {
  const station = HYROX_STATION_MAP[s.station_id as HyroxStationId];
  if (station?.analysisMode === "penalty_check") {
    return s.total_reps > 0 ? Math.round((s.clean_reps / s.total_reps) * 100) : 0;
  }
  return (s.top_issues?.length ?? 0) === 0 ? 100 : Math.max(25, 100 - s.top_issues.length * 30);
}

export async function GET(request: Request) {
  const rl = checkRateLimit("progress-get", getClientIp(request), 90, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  const sb = getSupabaseAdmin();
  if (!sb) {
    return NextResponse.json({
      scope: "none",
      overview: {
        totalSessions: 0,
        totalReps: 0,
        cleanReps: 0,
        totalPenaltySec: 0,
        cleanRatePct: null,
        trendDeltaPct: null,
        streakDays: 0,
        stationsCovered: 0,
      },
      stations: [],
      recentSessions: [],
    });
  }

  const { searchParams } = new URL(request.url);
  const deviceId = (searchParams.get("deviceId") ?? "").trim().slice(0, 80);
  const { user } = await getUserFromRequest(request);

  if (!user && !deviceId) {
    return NextResponse.json(
      { error: "Sign in or provide a device ID." },
      { status: 400 },
    );
  }

  let query = sb
    .from("hyrox_sessions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (user) {
    query = query.eq("user_id", user.id);
  } else {
    query = query.eq("device_id", deviceId).is("user_id", null);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "Could not load progress." }, { status: 500 });
  }

  const rows = (data ?? []) as HyroxSessionRow[];
  const validRows = rows.filter((r) => {
    const st = HYROX_STATION_MAP[r.station_id as HyroxStationId];
    if (st?.analysisMode === "penalty_check") return r.total_reps > 0;
    return true;
  });

  const totalReps = validRows.reduce((a, r) => a + r.total_reps, 0);
  const cleanReps = validRows.reduce((a, r) => a + r.clean_reps, 0);
  const totalPenaltySec = validRows.reduce((a, r) => a + r.estimated_penalty_sec, 0);
  const cleanRatePct = totalReps > 0 ? Math.round((cleanReps / totalReps) * 100) : null;

  const scoresNewestFirst = validRows.map(sessionQualityScore);
  let trendDeltaPct: number | null = null;
  if (scoresNewestFirst.length >= 4) {
    const recentSlice = scoresNewestFirst.slice(0, Math.min(5, Math.floor(scoresNewestFirst.length / 2)));
    const prevSlice = scoresNewestFirst.slice(recentSlice.length, recentSlice.length * 2);
    if (prevSlice.length > 0) {
      const recentAvg = recentSlice.reduce((a, b) => a + b, 0) / recentSlice.length;
      const prevAvg = prevSlice.reduce((a, b) => a + b, 0) / prevSlice.length;
      trendDeltaPct = Math.round(recentAvg - prevAvg);
    }
  }

  const uniqueStations = new Set(validRows.map((r) => r.station_id));
  const devicesUsed = Array.from(
    new Set(rows.map((r) => r.device_type).filter(Boolean) as string[]),
  );

  const stations = HYROX_STATIONS.map((station) => {
    const stRows = validRows.filter((r) => r.station_id === station.id);
    if (stRows.length === 0) return null;

    const stTotalReps = stRows.reduce((a, r) => a + r.total_reps, 0);
    const stCleanReps = stRows.reduce((a, r) => a + r.clean_reps, 0);
    const stRiskReps = stRows.reduce((a, r) => a + r.risk_reps, 0);
    const stPenaltySec = stRows.reduce((a, r) => a + r.estimated_penalty_sec, 0);
    const stCleanSets = stRows.filter((r) =>
      station.analysisMode === "penalty_check"
        ? r.risk_reps === 0 && r.total_reps > 0
        : (r.top_issues?.length ?? 0) === 0,
    ).length;

    const stScores = stRows.map(sessionQualityScore);
    const avgQualityPct = Math.round(stScores.reduce((a, b) => a + b, 0) / stScores.length);
    const bestQualityPct = Math.max(...stScores);

    let stationTrendDelta: number | null = null;
    if (stScores.length >= 2) {
      const half = Math.min(3, Math.floor(stScores.length / 2));
      const newer = stScores.slice(0, half);
      const older = stScores.slice(half, half * 2);
      if (older.length > 0) {
        const nAvg = newer.reduce((a, b) => a + b, 0) / newer.length;
        const oAvg = older.reduce((a, b) => a + b, 0) / older.length;
        stationTrendDelta = Math.round(nAvg - oAvg);
      }
    }

    const paceValues = stRows
      .map((r) => (r.rep_pace_rpm ? Number(r.rep_pace_rpm) : 0))
      .filter((v) => v > 0);
    const fastestPaceRpm = paceValues.length > 0 ? Math.max(...paceValues) : null;

    const issueCounts = new Map<string, number>();
    for (const r of stRows) {
      for (const issue of r.top_issues ?? []) {
        issueCounts.set(
          issue.faultCode,
          (issueCounts.get(issue.faultCode) ?? 0) + (issue.count || 1),
        );
      }
    }
    const topFaultCode =
      Array.from(issueCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    // Chronological sparkline (oldest -> newest, up to 8 points)
    const sparkline = stRows
      .slice(0, 8)
      .reverse()
      .map((r) => ({
        date: r.created_at,
        score: sessionQualityScore(r),
      }));

    return {
      stationId: station.id,
      stationName: station.name,
      shortName: station.shortName,
      analysisMode: station.analysisMode,
      sessionsCount: stRows.length,
      cleanSets: stCleanSets,
      totalReps: stTotalReps,
      cleanReps: stCleanReps,
      riskReps: stRiskReps,
      totalPenaltySec: stPenaltySec,
      avgPenaltySec: Math.round(stPenaltySec / stRows.length),
      avgQualityPct,
      bestQualityPct,
      trendDeltaPct: stationTrendDelta,
      fastestPaceRpm,
      topFaultCode,
      sparkline,
    };
  }).filter(Boolean);

  const streakDays = computeStreakDays(rows.map((r) => r.created_at));

  // Rolling 7-day weekly summary for the Strava-style Share Weekly sticker
  const dayNames = ["S", "M", "T", "W", "T", "F", "S"];
  const activeDaySet = new Set(validRows.map((r) => r.created_at.slice(0, 10)));
  const weekDays: Array<{ label: string; iso: string; active: boolean }> = [];
  const weekIsoSet = new Set<string>();
  const nowUtc = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate()));
    d.setUTCDate(d.getUTCDate() - i);
    const iso = d.toISOString().slice(0, 10);
    weekIsoSet.add(iso);
    weekDays.push({ label: dayNames[d.getUTCDay()], iso, active: activeDaySet.has(iso) });
  }
  const weekRows = validRows.filter((r) => weekIsoSet.has(r.created_at.slice(0, 10)));
  const weekReps = weekRows.reduce((a, r) => a + r.total_reps, 0);
  const weekCleanReps = weekRows.reduce((a, r) => a + r.clean_reps, 0);
  const weekPenaltySec = weekRows.reduce((a, r) => a + r.estimated_penalty_sec, 0);
  const weekDurationSec = weekRows.reduce((a, r) => a + r.duration_sec, 0);
  const weekStations = new Set(weekRows.map((r) => r.station_id)).size;

  return NextResponse.json(
    {
      scope: user ? "account" : "device",
      username: user?.displayName ?? null,
      devicesUsed,
      overview: {
        totalSessions: validRows.length,
        totalReps,
        cleanReps,
        totalPenaltySec,
        cleanRatePct,
        trendDeltaPct,
        streakDays,
        stationsCovered: uniqueStations.size,
      },
      weekly: {
        sets: weekRows.length,
        totalReps: weekReps,
        cleanReps: weekCleanReps,
        cleanRatePct: weekReps > 0 ? Math.round((weekCleanReps / weekReps) * 100) : null,
        penaltySec: weekPenaltySec,
        durationSec: weekDurationSec,
        stationsCovered: weekStations,
        activeDaysCount: weekDays.filter((d) => d.active).length,
        streakDays,
        days: weekDays,
      },
      stations,
      recentSessions: rows.slice(0, 30),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
