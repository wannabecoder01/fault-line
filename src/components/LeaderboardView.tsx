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

      {/* Station Filter Strip */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setStation("all")}
          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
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
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
              station === s.id
                ? "border-[#141413] bg-[#141413] text-white"
                : "border-[#e6e4de] bg-white text-[#52514c] hover:border-[#141413]"
            }`}
          >
            0{s.order} {s.shortName}
          </button>
        ))}
      </div>

      {/* Table */}
      <section className="overflow-x-auto rounded-xl border border-[#e6e4de] bg-white">
        {!loading && (data?.entries.length ?? 0) === 0 ? (
          <div className="p-10 text-center text-xs text-[#686762]">
            No ranked athletes on this board yet. Sign in and finish a set to claim #1.
          </div>
        ) : (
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
              {(data?.entries ?? []).map((row) => (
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
                  <td className="px-3 py-3 font-mono tabular-nums">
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
        )}
      </section>
    </div>
  );
}
