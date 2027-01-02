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

function RankBadge({ rank }: { rank: number }) {
  const tone =
    rank === 1
      ? "bg-[#ff9f0a]/15 text-[#c77700]"
      : rank === 2
        ? "bg-[#e5e5ea] text-[#3a3a3c]"
        : rank === 3
          ? "bg-[#a2845e]/15 text-[#7c613e]"
          : "bg-[#f2f2f7] text-[#6e6e73]";
  return (
    <span
      className={`font-rounded flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold tabular-nums ${tone}`}
    >
      {rank}
    </span>
  );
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
    <div className="animate-slide-up space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-bold tracking-[-0.02em] text-black">
            Rankings
          </h2>
          <p className="mt-0.5 text-[13px] text-[#6e6e73]">
            {data?.mode === "penalty_check"
              ? "Lowest penalty, then clean %, then pace."
              : data?.mode === "efficiency_coach"
                ? "Cleanest sets and practice volume."
                : "Overall across all 8 stations."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!user && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="ios-press rounded-full bg-[#ff0033] px-4 py-1.5 text-[13px] font-semibold text-white"
            >
              Sign in
            </button>
          )}
          <button
            type="button"
            onClick={() => load(station)}
            disabled={loading}
            aria-label="Refresh leaderboard"
            className="ios-press inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#6e6e73] shadow-[0_1px_4px_rgba(0,0,0,0.06)] hover:text-black disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Horizontal station pills */}
      <div className="no-scrollbar -mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        <button
          type="button"
          onClick={() => setStation("all")}
          className={`ios-press shrink-0 snap-start rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition ${
            station === "all"
              ? "bg-black text-white"
              : "bg-white text-[#6e6e73] shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:text-black"
          }`}
        >
          All
        </button>
        {HYROX_STATIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setStation(s.id)}
            className={`ios-press shrink-0 snap-start rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition ${
              station === s.id
                ? "bg-black text-white"
                : "bg-white text-[#6e6e73] shadow-[0_1px_3px_rgba(0,0,0,0.05)] hover:text-black"
            }`}
          >
            {s.shortName}
          </button>
        ))}
      </div>

      {!loading && entries.length === 0 ? (
        <div className="ios-card px-6 py-12 text-center">
          <Trophy className="mx-auto h-7 w-7 text-[#c7c7cc]" />
          <p className="mt-3 text-[15px] font-semibold text-black">
            No rankings yet
          </p>
          <p className="mt-1 text-[13px] text-[#6e6e73]">
            Sign in and finish a set to claim #1.
          </p>
        </div>
      ) : (
        <section className="ios-card overflow-hidden">
          <ul className="divide-y divide-[#e5e5ea]">
            {entries.map((row) => (
              <li
                key={row.username}
                className={`flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5 ${
                  row.isYou ? "bg-[#f9f9fb]" : ""
                }`}
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <RankBadge rank={row.rank} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[15px] font-semibold text-black">
                        @{row.username}
                      </span>
                      {row.isYou && (
                        <span className="shrink-0 rounded-full bg-black px-2 py-0.5 text-[10px] font-semibold text-white">
                          You
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[12px] text-[#8e8e93]">
                      {row.sessions} {row.sessions === 1 ? "set" : "sets"}
                      {data?.mode === "overall"
                        ? ` · ${row.stationsCovered}/8 stations`
                        : ""}
                      {data?.mode === "penalty_check" && row.bestPaceRpm
                        ? ` · ${row.bestPaceRpm} rpm`
                        : ""}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-rounded text-[19px] font-bold leading-none text-black tabular-nums">
                    {row.cleanRatePct}%
                  </p>
                  <p
                    className={`mt-1 text-[12px] font-medium tabular-nums ${
                      row.avgPenaltySec > 0 ? "text-[#ff0033]" : "text-[#34c759]"
                    }`}
                  >
                    {row.avgPenaltySec === 0 ? "0s avg" : `+${row.avgPenaltySec}s avg`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
