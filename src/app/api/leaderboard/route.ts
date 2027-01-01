import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { HYROX_STATION_MAP, type HyroxStationId } from "@/lib/hyrox-rules";
import { getSupabaseAdmin, type HyroxSessionRow } from "@/lib/supabase";

import {
  checkRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const rl = checkRateLimit("leaderboard-get", getClientIp(request), 90, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl.retryAfterSec);

  const sb = getSupabaseAdmin();
  if (!sb) {
    return NextResponse.json({ station: "all", entries: [] });
  }

  const { searchParams } = new URL(request.url);
  const stationParam = (searchParams.get("station") ?? "all").trim();
  const isSpecific =
    stationParam !== "all" && stationParam in HYROX_STATION_MAP;
  const stationObj = isSpecific
    ? HYROX_STATION_MAP[stationParam as HyroxStationId]
    : null;

  const { user } = await getUserFromRequest(request);

  let query = sb
    .from("hyrox_sessions")
    .select(
      "station_id, username, duration_sec, total_reps, clean_reps, risk_reps, estimated_penalty_sec, top_issues, rep_pace_rpm",
    )
    .not("username", "is", null)
    .limit(1000);

  if (isSpecific) {
    query = query.eq("station_id", stationParam);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: "Could not load leaderboard." },
      { status: 500 },
    );
  }

  const rows = (data ?? []) as Array<
    Pick<
      HyroxSessionRow,
      | "station_id"
      | "username"
      | "duration_sec"
      | "total_reps"
      | "clean_reps"
      | "risk_reps"
      | "estimated_penalty_sec"
      | "top_issues"
      | "rep_pace_rpm"
    >
  >;

  const map = new Map<
    string,
    {
      username: string;
      sessions: number;
      cleanSets: number;
      totalReps: number;
      cleanReps: number;
      totalPenaltySec: number;
      bestPaceRpm: number;
      totalDurationSec: number;
      stations: Set<string>;
    }
  >();

  for (const r of rows) {
    if (!r.username) continue;
    const st = HYROX_STATION_MAP[r.station_id as HyroxStationId];
    if (!st) continue;
    // Exclude 0-rep failed captures on penalty stations from leaderboard rankings
    if (st.analysisMode === "penalty_check" && r.total_reps < 2) continue;

    let agg = map.get(r.username);
    if (!agg) {
      agg = {
        username: r.username,
        sessions: 0,
        cleanSets: 0,
        totalReps: 0,
        cleanReps: 0,
        totalPenaltySec: 0,
        bestPaceRpm: 0,
        totalDurationSec: 0,
        stations: new Set(),
      };
      map.set(r.username, agg);
    }

    agg.sessions += 1;
    agg.totalReps += r.total_reps;
    agg.cleanReps += r.clean_reps;
    agg.totalPenaltySec += r.estimated_penalty_sec;
    agg.totalDurationSec += r.duration_sec;
    agg.stations.add(r.station_id);
    if (r.rep_pace_rpm && Number(r.rep_pace_rpm) > agg.bestPaceRpm) {
      agg.bestPaceRpm = Number(r.rep_pace_rpm);
    }
    const isCleanSet =
      st.analysisMode === "penalty_check"
        ? r.risk_reps === 0
        : (r.top_issues?.length ?? 0) === 0;
    if (isCleanSet) agg.cleanSets += 1;
  }

  const entries = Array.from(map.values()).map((a) => {
    const cleanRatePct =
      a.totalReps > 0
        ? Math.round((a.cleanReps / a.totalReps) * 100)
        : Math.round((a.cleanSets / Math.max(1, a.sessions)) * 100);
    const avgPenaltySec = Math.round(a.totalPenaltySec / Math.max(1, a.sessions));
    return {
      username: a.username,
      isYou: Boolean(user && user.username === a.username),
      sessions: a.sessions,
      stationsCovered: a.stations.size,
      totalReps: a.totalReps,
      cleanReps: a.cleanReps,
      cleanSets: a.cleanSets,
      cleanRatePct,
      avgPenaltySec,
      totalPenaltySec: a.totalPenaltySec,
      bestPaceRpm: a.bestPaceRpm > 0 ? Number(a.bestPaceRpm.toFixed(1)) : null,
      totalDurationSec: a.totalDurationSec,
    };
  });

  if (stationObj?.analysisMode === "penalty_check") {
    entries.sort(
      (a, b) =>
        a.avgPenaltySec - b.avgPenaltySec ||
        b.cleanRatePct - a.cleanRatePct ||
        (b.bestPaceRpm ?? 0) - (a.bestPaceRpm ?? 0) ||
        b.cleanReps - a.cleanReps,
    );
  } else if (stationObj?.analysisMode === "efficiency_coach") {
    entries.sort(
      (a, b) =>
        b.cleanRatePct - a.cleanRatePct ||
        b.cleanSets - a.cleanSets ||
        b.totalDurationSec - a.totalDurationSec,
    );
  } else {
    entries.sort(
      (a, b) =>
        b.stationsCovered - a.stationsCovered ||
        a.avgPenaltySec - b.avgPenaltySec ||
        b.cleanRatePct - a.cleanRatePct ||
        b.sessions - a.sessions,
    );
  }

  return NextResponse.json(
    {
      station: isSpecific ? stationParam : "all",
      mode: stationObj?.analysisMode ?? "overall",
      entries: entries.slice(0, 50).map((e, i) => ({ rank: i + 1, ...e })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
