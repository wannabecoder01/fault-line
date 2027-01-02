"use client";

import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus, RefreshCw } from "lucide-react";
import { getDeviceId } from "@/lib/analytics";
import { HYROX_STATION_MAP, type HyroxStationId } from "@/lib/hyrox-rules";
import { FAULT_LABELS } from "@/lib/pose-analyzers";
import { ActivityRing } from "./ActivityRing";
import type { ClientUser } from "./AuthModal";
import { LeaderboardView } from "./LeaderboardView";
import { ShareWeeklyCard, type WeeklyProgressData } from "./ShareWeeklyCard";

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
  weekly?: WeeklyProgressData;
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

function TrendPill({ delta }: { delta: number | null }) {
  if (delta === null) {
    return <span className="text-[12px] font-medium text-[#8e8e93]">Tracking</span>;
  }
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-[#34c759]/12 px-2 py-0.5 text-[12px] font-semibold text-[#1e8e3e]">
        <ArrowUpRight className="h-3.5 w-3.5" />+{delta}%
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 rounded-full bg-[#ff0033]/12 px-2 py-0.5 text-[12px] font-semibold text-[#d9002b]">
        <ArrowDownRight className="h-3.5 w-3.5" />
        {delta}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 rounded-full bg-[#f2f2f7] px-2 py-0.5 text-[12px] font-semibold text-[#6e6e73]">
      <Minus className="h-3.5 w-3.5" />
      Steady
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

  const cleanPct = data?.overview.cleanRatePct ?? 0;
  const hasCleanPct =
    data?.overview.cleanRatePct !== null &&
    data?.overview.cleanRatePct !== undefined;

  return (
    <div className="animate-slide-up space-y-5">
      {/* Sliding iOS Segmented Control */}
      <div className="flex items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Progress sections"
          className="relative grid w-full max-w-[280px] grid-cols-2 rounded-full bg-[#e5e5ea]/80 p-1"
        >
          <div
            aria-hidden="true"
            className={`absolute bottom-1 top-1 w-[calc(50%-4px)] rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.08)] transition-transform duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] ${
              subTab === "leaderboard"
                ? "translate-x-[calc(100%+4px)]"
                : "translate-x-1"
            }`}
          />
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "progress"}
            onClick={() => setSubTab("progress")}
            className={`relative z-10 rounded-full py-1.5 text-[13px] font-semibold transition-colors ${
              subTab === "progress" ? "text-black" : "text-[#6e6e73]"
            }`}
          >
            Summary
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "leaderboard"}
            onClick={() => setSubTab("leaderboard")}
            className={`relative z-10 rounded-full py-1.5 text-[13px] font-semibold transition-colors ${
              subTab === "leaderboard" ? "text-black" : "text-[#6e6e73]"
            }`}
          >
            Leaderboard
          </button>
        </div>

        {subTab === "progress" && (
          <button
            type="button"
            onClick={load}
            disabled={loading}
            aria-label="Refresh progress"
            className="ios-press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#6e6e73] shadow-[0_1px_4px_rgba(0,0,0,0.06)] hover:text-black disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        )}
      </div>

      {subTab === "leaderboard" ? (
        <LeaderboardView user={user} onOpenAuth={onOpenAuth} />
      ) : (
        <>
          {/* Apple Fitness-style Dark Hero Summary Card */}
          <section className="ios-dark-card p-5 text-white sm:p-6">
            <div className="flex items-center justify-between gap-5">
              <div className="min-w-0 flex-1 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-medium text-white/60">
                      {user ? `@${user.displayName}` : "This device"}
                    </p>
                    <h2 className="mt-0.5 text-[24px] font-bold tracking-[-0.02em] text-white">
                      {hasCleanPct ? `${cleanPct}% clean form` : "Start tracking"}
                    </h2>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <p className="font-rounded text-[22px] font-bold leading-none text-white tabular-nums">
                      {data?.overview.totalSessions ?? 0}
                    </p>
                    <p className="mt-1 text-[11px] text-white/55">Sets</p>
                  </div>
                  <div>
                    <p className="font-rounded text-[22px] font-bold leading-none text-white tabular-nums">
                      {data?.overview.streakDays ?? 0}d
                    </p>
                    <p className="mt-1 text-[11px] text-white/55">Streak</p>
                  </div>
                  <div>
                    <p
                      className={`font-rounded text-[22px] font-bold leading-none tabular-nums ${
                        (data?.overview.totalPenaltySec ?? 0) > 0
                          ? "text-[#ff3b5c]"
                          : "text-[#30d158]"
                      }`}
                    >
                      {data?.overview.totalPenaltySec ?? 0}s
                    </p>
                    <p className="mt-1 text-[11px] text-white/55">Penalty</p>
                  </div>
                </div>
              </div>

              <ActivityRing
                percent={hasCleanPct ? cleanPct : 0}
                size={104}
                strokeWidth={11}
                color={
                  !hasCleanPct
                    ? "rgba(255,255,255,0.22)"
                    : cleanPct >= 80
                      ? "#30d158"
                      : "#ff0033"
                }
                dark
                label={hasCleanPct ? `${cleanPct}%` : "0%"}
                sublabel={`${data?.overview.stationsCovered ?? 0}/8`}
              />
            </div>

            {(data?.weekly && (data.weekly.sets > 0 || data.weekly.streakDays > 0)) || !user ? (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                {data?.weekly && (data.weekly.sets > 0 || data.weekly.streakDays > 0) ? (
                  <>
                    <p className="text-[12px] text-white/65">
                      {data.weekly.sets} {data.weekly.sets === 1 ? "set" : "sets"} this week ·{" "}
                      {data.weekly.streakDays}d streak
                    </p>
                    <ShareWeeklyCard
                      weekly={data.weekly}
                      username={user?.displayName ?? null}
                    />
                  </>
                ) : (
                  <>
                    <p className="text-[12px] text-white/65">
                      Sign in to sync sets and join the leaderboard.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="ios-press shrink-0 rounded-full bg-white px-4 py-1.5 text-[12px] font-semibold text-black"
                    >
                      Sign in
                    </button>
                  </>
                )}
              </div>
            ) : null}
          </section>

          {/* Stations Breakdown */}
          <section className="space-y-2.5">
            <h3 className="px-1 text-[20px] font-bold tracking-[-0.02em] text-black">
              Stations
            </h3>
            {!loading && (data?.stations.length ?? 0) === 0 ? (
              <div className="ios-card px-6 py-10 text-center">
                <p className="text-[15px] font-semibold text-black">No sets yet</p>
                <p className="mt-1 text-[13px] text-[#6e6e73]">
                  Check a clip or live set to build your trends.
                </p>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {(data?.stations ?? []).map((st) => (
                  <article key={st.stationId} className="ios-card p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[16px] font-semibold tracking-[-0.01em] text-black">
                          {st.stationName}
                        </p>
                        <p className="mt-0.5 text-[12px] text-[#8e8e93]">
                          {st.sessionsCount} {st.sessionsCount === 1 ? "set" : "sets"} · Best{" "}
                          {st.bestQualityPct}%
                          {st.fastestPaceRpm ? ` · ${st.fastestPaceRpm} rpm` : ""}
                        </p>
                      </div>
                      <TrendPill delta={st.trendDeltaPct} />
                    </div>

                    {/* Crisp rounded Apple Fitness bar chart */}
                    <div className="mt-4 flex h-12 items-end gap-1.5">
                      {st.sparkline.map((pt, idx) => (
                        <div
                          key={`${pt.date}-${idx}`}
                          className="flex-1 rounded-full transition-all"
                          style={{
                            height: `${Math.max(18, pt.score)}%`,
                            backgroundColor:
                              pt.score >= 80
                                ? "#34c759"
                                : pt.score >= 50
                                  ? "#ff9f0a"
                                  : "#ff0033",
                            opacity:
                              0.45 +
                              (idx / Math.max(1, st.sparkline.length - 1)) * 0.55,
                          }}
                          title={`${new Date(pt.date).toLocaleDateString()}: ${pt.score}%`}
                        />
                      ))}
                    </div>

                    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e5ea] pt-2.5 text-[12px] text-[#6e6e73]">
                      <span>
                        {st.analysisMode === "penalty_check"
                          ? `${st.avgQualityPct}% clean · ${st.avgPenaltySec}s avg penalty`
                          : `${st.cleanSets}/${st.sessionsCount} clean sets`}
                      </span>
                      {st.topFaultCode && (
                        <span className="truncate font-medium text-[#ff0033]">
                          {FAULT_LABELS[st.topFaultCode] ?? st.topFaultCode}
                        </span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Recent Synced History */}
          {(data?.recentSessions.length ?? 0) > 0 && (
            <section className="space-y-2.5">
              <h3 className="px-1 text-[20px] font-bold tracking-[-0.02em] text-black">
                History
              </h3>
              <div className="ios-card overflow-hidden">
                <ul className="divide-y divide-[#e5e5ea]">
                  {(data?.recentSessions ?? []).slice(0, 15).map((s) => {
                    const st = HYROX_STATION_MAP[s.station_id as HyroxStationId];
                    const isPen = st?.analysisMode === "penalty_check";
                    const hasIssue =
                      isPen && (s.total_reps === 0 || s.estimated_penalty_sec > 0);
                    return (
                      <li
                        key={s.id}
                        className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[15px] font-semibold text-black">
                            {s.station_name}
                          </p>
                          <p className="mt-0.5 truncate text-[12px] text-[#8e8e93]">
                            {s.duration_sec}s · {s.device_type ?? "device"} ·{" "}
                            {new Date(s.created_at).toLocaleDateString()}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold tabular-nums ${
                            hasIssue
                              ? "bg-[#ff0033]/12 text-[#d9002b]"
                              : "bg-[#34c759]/12 text-[#1e8e3e]"
                          }`}
                        >
                          {isPen
                            ? s.total_reps === 0
                              ? "0 reps"
                              : `${s.clean_reps}/${s.total_reps}${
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
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
