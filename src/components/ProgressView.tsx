"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, RefreshCw, Trophy, Video } from "lucide-react";
import { getDeviceId } from "@/lib/analytics";
import { HYROX_STATION_MAP, type HyroxStationId } from "@/lib/hyrox-rules";
import { FAULT_LABELS } from "@/lib/pose-analyzers";
import type { ClientUser } from "./AuthModal";
import { LeaderboardView } from "./LeaderboardView";

interface StationProgress {
  stationId: HyroxStationId;
  stationName: string;
  shortName: string;
  analysisMode: "penalty_check" | "efficiency_coach";
  sessionsCount: number;
  cleanSets: number;
  totalReps: number;
  cleanReps: number;
  riskReps: number;
  totalPenaltySec: number;
  avgPenaltySec: number;
  avgQualityPct: number;
  bestQualityPct: number;
  trendDeltaPct: number | null;
  fastestPaceRpm: number | null;
  topFaultCode: string | null;
  sparkline: Array<{ date: string; score: number }>;
}

interface ProgressResponse {
  scope: "account" | "device" | "none";
  username: string | null;
  devicesUsed: string[];
  overview: {
    totalSessions: number;
    totalReps: number;
    cleanReps: number;
    totalPenaltySec: number;
    cleanRatePct: number | null;
    trendDeltaPct: number | null;
    streakDays: number;
    stationsCovered: number;
  };
  stations: StationProgress[];
  recentSessions: Array<{
    id: string;
    created_at: string;
    station_id: string;
    station_name: string;
    source: string;
    duration_sec: number;
    total_reps: number;
    clean_reps: number;
    risk_reps: number;
    estimated_penalty_sec: number;
    device_type: string | null;
    rep_pace_rpm?: number | null;
  }>;
}

interface ProgressViewProps {
  user: ClientUser | null;
  onOpenAuth: () => void;
}

function TrendBadge({ delta }: { delta: number | null }) {
  if (delta === null) {
    return (
      <span className="font-mono text-[10px] text-[#8d8c86]">Need more sets</span>
    );
  }
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-sm bg-[#f1f0ec] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#141413]">
        <ArrowUpRight className="h-3 w-3" />+{delta}% improving
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-sm bg-[#D20A2E] px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
        <ArrowDownRight className="h-3 w-3" />
        {delta}% dip
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-sm bg-[#f1f0ec] px-1.5 py-0.5 font-mono text-[10px] text-[#52514c]">
      <Minus className="h-3 w-3" /> Steady
    </span>
  );
}

export function ProgressView({ user, onOpenAuth }: ProgressViewProps) {
  const [subTab, setSubTab] = useState<"progress" | "leaderboard">("progress");
  const [data, setData] = useState<ProgressResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ deviceId: getDeviceId() });
      const res = await fetch(`/api/progress?${qs}`, { cache: "no-store" });
      if (res.ok) setData((await res.json()) as ProgressResponse);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  return (
    <div className="animate-slide-up mt-5 space-y-5">
      {/* Unified Progress / Leaderboard Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Progress sections"
          className="inline-flex items-center gap-0.5 rounded-lg border border-[#e6e4de] bg-white p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "progress"}
            onClick={() => setSubTab("progress")}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition ${
              subTab === "progress"
                ? "bg-[#141413] text-white"
                : "text-[#686762] hover:text-[#141413]"
            }`}
          >
            My Progress
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "leaderboard"}
            onClick={() => setSubTab("leaderboard")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition ${
              subTab === "leaderboard"
                ? "bg-[#141413] text-white"
                : "text-[#686762] hover:text-[#141413]"
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            Leaderboard
          </button>
        </div>

        {subTab === "progress" && (
          <div className="flex items-center gap-2">
            {!user && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="rounded-md bg-[#141413] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#2a2a28]"
              >
                Sign in / Join
              </button>
            )}
            <button
              type="button"
              onClick={load}
              disabled={loading}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium hover:border-[#141413] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        )}
      </div>

      {subTab === "leaderboard" ? (
        <LeaderboardView user={user} onOpenAuth={onOpenAuth} />
      ) : (
        <>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[#141413]">
              Your Progress
            </h2>
            <p className="text-xs text-[#686762]">
              {user
                ? `Synced across devices for @${user.displayName}${
                    data?.devicesUsed.length
                      ? ` (${data.devicesUsed.join(", ")})`
                      : ""
                  }`
                : "Showing practice from this device only. Sign in to sync across devices and join the leaderboard."}
            </p>
          </div>

      {/* Overview KPIs */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#e6e4de] bg-white p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#686762]">
            Sets Tracked
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
            {data?.overview.totalSessions ?? 0}
          </p>
          <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
            {data?.overview.stationsCovered ?? 0} / 8 stations tried
          </p>
        </div>

        <div className="rounded-xl border border-[#e6e4de] bg-white p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#686762]">
            Clean Rep Rate
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
            {data?.overview.cleanRatePct !== null && data?.overview.cleanRatePct !== undefined
              ? `${data.overview.cleanRatePct}%`
              : "—"}
          </p>
          <div className="mt-1">
            <TrendBadge delta={data?.overview.trendDeltaPct ?? null} />
          </div>
        </div>

        <div className="rounded-xl border border-[#e6e4de] bg-white p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#686762]">
            Penalty Risk Total
          </p>
          <p
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              (data?.overview.totalPenaltySec ?? 0) > 0 ? "text-[#D20A2E]" : "text-[#141413]"
            }`}
          >
            {data?.overview.totalPenaltySec ?? 0}s
          </p>
          <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
            {data?.overview.cleanReps ?? 0} / {data?.overview.totalReps ?? 0} clean reps
          </p>
        </div>

        <div className="rounded-xl border border-[#e6e4de] bg-white p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#686762]">
            Current Streak
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
            {data?.overview.streakDays ?? 0}d
          </p>
          <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
            Consecutive training days
          </p>
        </div>
      </section>

      {/* Station-by-Station Breakdown */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#686762]">
          Progress by Station
        </h3>
        {!loading && (data?.stations.length ?? 0) === 0 ? (
          <div className="rounded-xl border border-dashed border-[#d6d3cb] bg-white p-8 text-center text-xs text-[#686762]">
            Complete a set on the Check tab to start tracking your improvement over time.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {(data?.stations ?? []).map((st) => (
              <article
                key={st.stationId}
                className="rounded-xl border border-[#e6e4de] bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#141413]">
                      {st.stationName}
                    </p>
                    <p className="font-mono text-[10px] text-[#8d8c86]">
                      {st.sessionsCount} set(s) · Best {st.bestQualityPct}%
                      {st.fastestPaceRpm ? ` · Best pace ${st.fastestPaceRpm} rpm` : ""}
                    </p>
                  </div>
                  <TrendBadge delta={st.trendDeltaPct} />
                </div>

                {/* Mini Monochrome Trend Bars */}
                <div className="mt-3 flex h-10 items-end gap-1">
                  {st.sparkline.map((pt, idx) => (
                    <div
                      key={`${pt.date}-${idx}`}
                      className="flex-1 rounded-xs bg-[#141413]/85 transition-all"
                      style={{
                        height: `${Math.max(15, pt.score)}%`,
                        opacity: 0.35 + (idx / Math.max(1, st.sparkline.length - 1)) * 0.65,
                      }}
                      title={`${new Date(pt.date).toLocaleDateString()}: ${pt.score}%`}
                    />
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#f0efe9] pt-2.5 text-[11px] text-[#52514c]">
                  <span>
                    {st.analysisMode === "penalty_check"
                      ? `Avg ${st.avgQualityPct}% clean · ${st.avgPenaltySec}s avg penalty`
                      : `${st.cleanSets}/${st.sessionsCount} clean sets`}
                  </span>
                  {st.topFaultCode && (
                    <span className="truncate font-mono text-[10px] text-[#D20A2E]">
                      Focus: {FAULT_LABELS[st.topFaultCode] ?? st.topFaultCode}
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Recent Synced Sessions */}
      {(data?.recentSessions.length ?? 0) > 0 && (
        <section className="rounded-xl border border-[#e6e4de] bg-white p-5">
          <h3 className="border-b border-[#f0efe9] pb-3 text-xs font-semibold uppercase tracking-[0.08em] text-[#141413]">
            Recent History
          </h3>
          <ul className="mt-2 divide-y divide-[#f0efe9]">
            {(data?.recentSessions ?? []).slice(0, 15).map((s) => {
              const st = HYROX_STATION_MAP[s.station_id as HyroxStationId];
              const isPen = st?.analysisMode === "penalty_check";
              return (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-medium text-[#141413]">{s.station_name}</p>
                    <p className="font-mono text-[10px] text-[#8d8c86]">
                      <Video className="mr-1 inline h-2.5 w-2.5" />
                      {s.source} · {s.duration_sec}s · {s.device_type ?? "device"} ·{" "}
                      {new Date(s.created_at).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={`rounded-sm px-2 py-0.5 font-mono text-[10px] font-medium ${
                      isPen && (s.total_reps === 0 || s.estimated_penalty_sec > 0)
                        ? "bg-[#D20A2E]/10 text-[#a80824]"
                        : "bg-[#f1f0ec] text-[#141413]"
                    }`}
                  >
                    {isPen
                      ? s.total_reps === 0
                        ? "0 reps"
                        : `${s.clean_reps}/${s.total_reps} clean${
                            s.estimated_penalty_sec > 0
                              ? ` · +${s.estimated_penalty_sec}s`
                              : ""
                          }`
                      : "Checked"}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
        </>
      )}
    </div>
  );
}
