"use client";

import { useEffect, useState } from "react";
import { RefreshCw, Trophy } from "lucide-react";
import { HYROX_STATIONS, type HyroxStationId } from "@/lib/hyrox-rules";
import type { ClientUser } from "./AuthModal";

interface LeaderboardEntry {
  rank: number;
  username: string;
  isYou: boolean;
  sessions: number;
  stationsCovered: number;
  totalReps: number;
  cleanReps: number;
  cleanSets: number;
  cleanRatePct: number;
  avgPenaltySec: number;
  totalPenaltySec: number;
  bestPaceRpm: number | null;
  totalDurationSec: number;
}

interface LeaderboardResponse {
  station: string;
  mode: "overall" | "penalty_check" | "efficiency_coach";
  entries: LeaderboardEntry[];
}

interface LeaderboardViewProps {
  user: ClientUser | null;
  onOpenAuth: () => void;
}

export function LeaderboardView({ user, onOpenAuth }: LeaderboardViewProps) {
  const [station, setStation] = useState<"all" | HyroxStationId>("all");
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async (target: string) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/leaderboard?station=${encodeURIComponent(target)}`,
        { cache: "no-store" },
      );
      if (res.ok) setData((await res.json()) as LeaderboardResponse);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(station);
  }, [station, user?.id]);

  const entries = data?.entries ?? [];

  return (
    <div className="animate-slide-up mt-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-[#141413]">
            <Trophy className="h-4 w-4" />
            Leaderboard
          </h2>
          <p className="text-xs text-[#686762]">
            {data?.mode === "penalty_check"
              ? "Ranked by lowest average penalty, then clean rep %, then fastest rep pace (min 2 reps per set)."
              : data?.mode === "efficiency_coach"
                ? "Ranked by cleanest sets and completed practice volume. Equipment times aren't sensor-verified."
                : "Overall ranking across all 8 stations: stations covered, lowest penalties, and clean form %."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!user && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-md bg-[#141413] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#2a2a28]"
            >
              Sign in to compete
            </button>
          )}
          <button
            type="button"
            onClick={() => load(station)}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium hover:border-[#141413] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Horizontal-scroll strip on mobile, tidy wrap on desktop */}
      <div className="no-scrollbar -mx-4 flex flex-nowrap gap-1.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
        <button
          type="button"
          onClick={() => setStation("all")}
          className={`shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
            station === "all"
              ? "border-[#141413] bg-[#141413] text-white"
              : "border-[#e6e4de] bg-white text-[#52514c] hover:border-[#141413]"
          }`}
        >
          All Stations
        </button>
        {HYROX_STATIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setStation(s.id)}
            className={`shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium transition ${
              station === s.id
                ? "border-[#141413] bg-[#141413] text-white"
                : "border-[#e6e4de] bg-white text-[#52514c] hover:border-[#141413]"
            }`}
          >
            0{s.order} {s.shortName}
          </button>
        ))}
      </div>

      {!loading && entries.length === 0 ? (
        <div className="rounded-xl border border-[#e6e4de] bg-white p-10 text-center text-xs text-[#686762]">
          No ranked athletes on this board yet. Sign in and finish a set to claim #1.
        </div>
      ) : (
        <>
          {/* Mobile stacked cards — clean and zero horizontal scroll */}
          <div className="space-y-2 md:hidden">
            {entries.map((row) => (
              <article
                key={row.username}
                className={`rounded-xl border bg-white px-3.5 py-3 ${
                  row.isYou ? "border-[#141413] bg-[#f7f7f4]" : "border-[#e6e4de]"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#f1f0ec] font-mono text-xs font-semibold text-[#141413]">
                      {row.rank}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-[#141413]">
                          @{row.username}
                        </span>
                        {row.isYou && (
                          <span className="shrink-0 rounded-sm bg-[#141413] px-1.5 py-0.5 font-mono text-[9px] uppercase text-white">
                            You
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[10px] text-[#8d8c86]">
                        {row.sessions} {row.sessions === 1 ? "set" : "sets"}
                        {data?.mode === "overall" ? ` · ${row.stationsCovered}/8 stn` : ""}
                        {data?.mode === "penalty_check" && row.bestPaceRpm
                          ? ` · ${row.bestPaceRpm} rpm`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-base font-semibold leading-none text-[#141413] tabular-nums">
                      {row.cleanRatePct}%
                    </p>
                    <p
                      className={`mt-1 font-mono text-[10px] tabular-nums ${
                        row.avgPenaltySec > 0 ? "text-[#D20A2E] font-medium" : "text-[#686762]"
                      }`}
                    >
                      {row.avgPenaltySec === 0 ? "0s avg" : `+${row.avgPenaltySec}s avg`}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop Table */}
          <section className="hidden overflow-x-auto rounded-xl border border-[#e6e4de] bg-white md:block">
            <table className="w-full min-w-[560px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e6e4de] bg-[#fafaf8] font-mono text-[10px] uppercase tracking-[0.08em] text-[#686762]">
                  <th className="px-4 py-3">#</th>
                  <th className="px-3 py-3">Athlete</th>
                  <th className="px-3 py-3">Clean %</th>
                  <th className="px-3 py-3">Avg Penalty</th>
                  {data?.mode === "penalty_check" && (
                    <th className="px-3 py-3">Best Pace</th>
                  )}
                  {data?.mode === "overall" && (
                    <th className="px-3 py-3">Stations</th>
                  )}
                  <th className="px-3 py-3 text-right">Sets</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0efe9]">
                {entries.map((row) => (
                  <tr
                    key={row.username}
                    className={row.isYou ? "bg-[#f7f7f4] font-medium" : ""}
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-[#141413]">
                      {row.rank}
                    </td>
                    <td className="px-3 py-3">
                      <span className="text-[#141413]">@{row.username}</span>
                      {row.isYou && (
                        <span className="ml-2 rounded-sm bg-[#141413] px-1.5 py-0.5 font-mono text-[9px] uppercase text-white">
                          You
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums">
                      {row.cleanRatePct}%
                    </td>
                    <td
                      className={`px-3 py-3 font-mono tabular-nums ${
                        row.avgPenaltySec > 0 ? "text-[#D20A2E] font-medium" : ""
                      }`}
                    >
                      {row.avgPenaltySec === 0 ? "0s" : `+${row.avgPenaltySec}s`}
                    </td>
                    {data?.mode === "penalty_check" && (
                      <td className="px-3 py-3 font-mono tabular-nums">
                        {row.bestPaceRpm ? `${row.bestPaceRpm} rpm` : "—"}
                      </td>
                    )}
                    {data?.mode === "overall" && (
                      <td className="px-3 py-3 font-mono tabular-nums">
                        {row.stationsCovered} / 8
                      </td>
                    )}
                    <td className="px-3 py-3 text-right font-mono text-[#686762] tabular-nums">
                      {row.sessions}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
