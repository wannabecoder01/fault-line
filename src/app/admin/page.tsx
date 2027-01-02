"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Database,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Monitor,
  RefreshCw,
  RotateCcw,
  Sliders,
  Smartphone,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Users,
} from "lucide-react";
import { FaultFitLogo } from "@/components/FaultLineLogo";
import { BRAND } from "@/lib/brand";
import type { CoachThresholds, ThresholdDiffItem } from "@/lib/coach-thresholds";

const PENALTY_STATIONS = new Set([
  "wall-balls",
  "sandbag-lunges",
  "burpee-broad-jumps",
]);

interface DeviceInfoPayload {
  deviceType?: string;
  os?: string;
  browser?: string;
  displayMode?: "PWA" | "Browser";
  isStandalone?: boolean;
  screen?: string;
  viewport?: string;
  dpr?: number;
  touch?: boolean;
  timezone?: string;
  summary?: string;
}

interface ErrorLogRow {
  id: string;
  created_at: string;
  source: string;
  severity: string;
  error_code: string | null;
  message: string;
  context: Record<string, unknown> & { deviceInfo?: DeviceInfoPayload };
  user_id?: string | null;
  username?: string | null;
  device_id?: string | null;
}

interface SessionRow {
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
  user_id?: string | null;
  username?: string | null;
  device_id?: string | null;
}

interface FeedbackRow {
  id: string;
  created_at: string;
  station_id: string;
  station_name: string;
  rating: "good" | "bad";
  reason_tags: string[];
  note: string | null;
  user_id?: string | null;
  username?: string | null;
  device_id?: string | null;
}

interface EventRow {
  id: string;
  created_at: string;
  event_name: string;
  session_id: string | null;
  page_path: string;
  station_id: string | null;
  device_type: string | null;
  properties: Record<string, unknown> & { deviceInfo?: DeviceInfoPayload };
  user_id?: string | null;
  username?: string | null;
  device_id?: string | null;
}

interface UserProfileRow {
  id: string;
  username: string;
  display_name: string;
  email: string;
  created_at: string;
}

interface CoachConfigRow {
  id: string;
  version: number;
  created_at: string;
  created_by: string;
  change_summary: string;
  thresholds: CoachThresholds;
  is_active: boolean;
}

interface AdminSnapshot {
  storage: "supabase" | "memory";
  tablesReady: {
    error_logs: boolean;
    hyrox_sessions: boolean;
    hyrox_feedback: boolean;
    analytics_events: boolean;
    user_profiles: boolean;
    coach_config: boolean;
  };
  errors: ErrorLogRow[];
  sessions: SessionRow[];
  feedback: FeedbackRow[];
  events: EventRow[];
  users: UserProfileRow[];
  configs: CoachConfigRow[];
}

interface AiProposal {
  provider: string;
  model: string;
  currentVersion: number;
  changeSummary: string;
  rationale: string;
  stationNotes: string[];
  currentThresholds: CoachThresholds;
  proposedThresholds: CoachThresholds;
  diffs: ThresholdDiffItem[];
}

type AdminTab = "overview" | "users" | "errors" | "checks" | "tuning";
type DisplayMode = "PWA" | "Browser" | "Unknown";

function resolveDisplayMode(
  info?: DeviceInfoPayload | null,
  fallbackType?: string | null,
): DisplayMode {
  if (info?.displayMode === "PWA" || info?.isStandalone === true) return "PWA";
  if (info?.displayMode === "Browser" || info?.isStandalone === false) return "Browser";
  if (fallbackType) {
    if (/\bpwa\b|standalone/i.test(fallbackType)) return "PWA";
    if (/\bbrowser\b/i.test(fallbackType)) return "Browser";
  }
  return "Unknown";
}

function actorLabel(username?: string | null, deviceId?: string | null): string {
  if (username) return `@${username}`;
  if (deviceId) return `guest:${deviceId.slice(-6)}`;
  return "guest";
}

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function timeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  const m = Math.floor(diffSec / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function formatDeviceSummary(info?: DeviceInfoPayload | null, fallback?: string | null): string {
  if (info?.deviceType || info?.os || info?.browser) {
    return [info.deviceType, info.os, info.browser, info.screen]
      .filter(Boolean)
      .join(" · ");
  }
  if (info?.summary) return info.summary;
  return fallback || "Unknown device";
}

const USER_CHIP_COLORS = [
  "bg-[#ff0033]/10 text-[#d9002b]",
  "bg-[#007aff]/10 text-[#0055b3]",
  "bg-[#34c759]/12 text-[#1b7f36]",
  "bg-[#ff9f0a]/15 text-[#9a5b00]",
  "bg-[#af52de]/12 text-[#7a24a8]",
  "bg-black/8 text-black",
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function ActorChip({
  username,
  deviceId,
}: {
  username?: string | null;
  deviceId?: string | null;
}) {
  const cls = username
    ? USER_CHIP_COLORS[hashString(username) % USER_CHIP_COLORS.length]
    : "bg-black/[0.05] text-[#6e6e73]";
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cls}`}>
      {actorLabel(username, deviceId)}
    </span>
  );
}

function ModeBadge({ mode }: { mode: DisplayMode }) {
  if (mode === "Unknown") return null;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
        mode === "PWA"
          ? "bg-black text-white"
          : "bg-[#f2f2f7] text-[#6e6e73]"
      }`}
    >
      {mode}
    </span>
  );
}

export default function AdminDashboardPage() {
  const [authState, setAuthState] = useState<
    "checking" | "unconfigured" | "locked" | "authenticated"
  >("checking");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [data, setData] = useState<AdminSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<AdminTab>("overview");
  const [userFilter, setUserFilter] = useState<string>("all");
  const [errorFilter, setErrorFilter] = useState<"all" | "error" | "warning" | "pwa" | "browser">("all");
  const [checkFilter, setCheckFilter] = useState<"all" | "zero" | "flagged" | "upload" | "camera" | "bad">("all");
  const [copied, setCopied] = useState(false);

  // AI Tuning state
  const [aiProvider, setAiProvider] = useState<"auto" | "gemini" | "anthropic">("auto");
  const [focusNote, setFocusNote] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<AiProposal | null>(null);
  const [cfgBusy, setCfgBusy] = useState(false);
  const [cfgMsg, setCfgMsg] = useState<string | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/logs", { cache: "no-store" });
      if (res.status === 401) {
        setData(null);
        setAuthState("locked");
        return;
      }
      if (res.status === 503) {
        setData(null);
        setAuthState("unconfigured");
        return;
      }
      if (res.ok) {
        setData((await res.json()) as AdminSnapshot);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/login", { cache: "no-store" })
      .then((res) => res.json() as Promise<{ configured: boolean; authenticated: boolean }>)
      .then((status) => {
        if (!active) return;
        if (!status.configured) {
          setAuthState("unconfigured");
        } else if (status.authenticated) {
          setAuthState("authenticated");
          loadSnapshot();
        } else {
          setAuthState("locked");
        }
      })
      .catch(() => {
        if (active) setAuthState("locked");
      });
    return () => {
      active = false;
    };
  }, [loadSnapshot]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        setPassword("");
        setAuthState("authenticated");
        await loadSnapshot();
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthError(err.error ?? "Incorrect password.");
        if (res.status === 503) setAuthState("unconfigured");
      }
    } catch {
      setAuthError("Could not reach server. Try again.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLock = async () => {
    await fetch("/api/admin/login", { method: "DELETE" }).catch(() => {});
    setData(null);
    setPassword("");
    setAuthError(null);
    setAuthState("locked");
  };

  // Build device directory enriched with PWA/Browser modes and active calendar days
  const deviceDirectory = useMemo(() => {
    const map = new Map<
      string,
      {
        deviceId: string;
        summary: string;
        deviceType: string;
        os: string | null;
        browser: string | null;
        screen: string | null;
        timezone: string | null;
        modes: Set<DisplayMode>;
        users: Set<string>;
        activeDays: Set<string>;
        sessions: number;
        errors: number;
        feedback: number;
        lastSeen: string;
      }
    >();

    const touch = (
      deviceId: string | null | undefined,
      ts: string,
      info: DeviceInfoPayload | undefined,
      fallbackType: string | null | undefined,
      username: string | null | undefined,
      kind: "event" | "session" | "error" | "feedback",
    ) => {
      if (!deviceId) return;
      const mode = resolveDisplayMode(info, fallbackType);
      let row = map.get(deviceId);
      if (!row) {
        row = {
          deviceId,
          summary: formatDeviceSummary(info, fallbackType),
          deviceType: info?.deviceType ?? fallbackType ?? "Unknown",
          os: info?.os ?? null,
          browser: info?.browser ?? null,
          screen: info?.screen ?? null,
          timezone: info?.timezone ?? null,
          modes: new Set(),
          users: new Set(),
          activeDays: new Set([dayKey(ts)]),
          sessions: 0,
          errors: 0,
          feedback: 0,
          lastSeen: ts,
        };
        map.set(deviceId, row);
      } else {
        if (info?.os || info?.browser || info?.screen) {
          row.summary = formatDeviceSummary(info, fallbackType);
        }
        if (info?.os && !row.os) row.os = info.os;
        if (info?.browser && !row.browser) row.browser = info.browser;
        if (info?.screen && !row.screen) row.screen = info.screen;
        if (info?.timezone && !row.timezone) row.timezone = info.timezone;
        if (ts > row.lastSeen) row.lastSeen = ts;
        row.activeDays.add(dayKey(ts));
      }
      if (mode !== "Unknown") row.modes.add(mode);
      if (username) row.users.add(username);
      if (kind === "session") row.sessions += 1;
      if (kind === "error") row.errors += 1;
      if (kind === "feedback") row.feedback += 1;
    };

    for (const e of data?.events ?? []) {
      touch(e.device_id, e.created_at, e.properties?.deviceInfo, e.device_type, e.username, "event");
    }
    for (const s of data?.sessions ?? []) {
      touch(s.device_id, s.created_at, undefined, s.device_type, s.username, "session");
    }
    for (const er of data?.errors ?? []) {
      touch(er.device_id, er.created_at, er.context?.deviceInfo, null, er.username, "error");
    }
    for (const f of data?.feedback ?? []) {
      touch(f.device_id, f.created_at, undefined, null, f.username, "feedback");
    }

    return map;
  }, [data]);

  const matchesFilter = useCallback(
    (row: { username?: string | null; device_id?: string | null }) => {
      if (userFilter === "all") return true;
      if (userFilter === "accounts") return Boolean(row.username);
      if (userFilter === "guests") return !row.username;
      if (userFilter.startsWith("dev:")) return row.device_id === userFilter.slice(4);
      return row.username === userFilter;
    },
    [userFilter],
  );

  const filtered = useMemo(() => {
    return {
      // Ignore noisy legacy click events completely
      events: (data?.events ?? []).filter(matchesFilter),
      errors: (data?.errors ?? []).filter(matchesFilter),
      sessions: (data?.sessions ?? []).filter(matchesFilter),
      feedback: (data?.feedback ?? []).filter(matchesFilter),
    };
  }, [data, matchesFilter]);

  const userRollup = useMemo(() => {
    const profiles = data?.users ?? [];
    const byUsername = new Map<
      string,
      {
        username: string;
        displayName: string;
        email: string;
        createdAt: string;
        deviceIds: Set<string>;
        modes: Set<DisplayMode>;
        activeDays: Set<string>;
        sessions: number;
        feedback: number;
        badFeedback: number;
        errors: number;
        lastSeen: string | null;
      }
    >();

    for (const p of profiles) {
      byUsername.set(p.username, {
        username: p.username,
        displayName: p.display_name,
        email: p.email,
        createdAt: p.created_at,
        deviceIds: new Set(),
        modes: new Set(),
        activeDays: new Set(),
        sessions: 0,
        feedback: 0,
        badFeedback: 0,
        errors: 0,
        lastSeen: null,
      });
    }

    const markLast = (u: { lastSeen: string | null }, ts: string) => {
      if (!u.lastSeen || ts > u.lastSeen) u.lastSeen = ts;
    };

    for (const s of data?.sessions ?? []) {
      if (!s.username) continue;
      const u = byUsername.get(s.username);
      if (!u) continue;
      u.sessions += 1;
      if (s.device_id) u.deviceIds.add(s.device_id);
      const m = resolveDisplayMode(undefined, s.device_type);
      if (m !== "Unknown") u.modes.add(m);
      u.activeDays.add(dayKey(s.created_at));
      markLast(u, s.created_at);
    }
    for (const f of data?.feedback ?? []) {
      if (!f.username) continue;
      const u = byUsername.get(f.username);
      if (!u) continue;
      u.feedback += 1;
      if (f.rating === "bad") u.badFeedback += 1;
      if (f.device_id) u.deviceIds.add(f.device_id);
      u.activeDays.add(dayKey(f.created_at));
      markLast(u, f.created_at);
    }
    for (const e of data?.errors ?? []) {
      if (!e.username) continue;
      const u = byUsername.get(e.username);
      if (!u) continue;
      u.errors += 1;
      if (e.device_id) u.deviceIds.add(e.device_id);
      const m = resolveDisplayMode(e.context?.deviceInfo, null);
      if (m !== "Unknown") u.modes.add(m);
      u.activeDays.add(dayKey(e.created_at));
      markLast(u, e.created_at);
    }
    for (const ev of data?.events ?? []) {
      if (!ev.username) continue;
      const u = byUsername.get(ev.username);
      if (!u) continue;
      if (ev.device_id) u.deviceIds.add(ev.device_id);
      const m = resolveDisplayMode(ev.properties?.deviceInfo, ev.device_type);
      if (m !== "Unknown") u.modes.add(m);
      u.activeDays.add(dayKey(ev.created_at));
      markLast(u, ev.created_at);
    }

    const guestDevices = Array.from(deviceDirectory.values())
      .filter((d) => d.users.size === 0)
      .sort((a, b) => (b.lastSeen > a.lastSeen ? 1 : -1));

    return {
      list: Array.from(byUsername.values()).sort(
        (a, b) => (b.lastSeen ?? b.createdAt).localeCompare(a.lastSeen ?? a.createdAt),
      ),
      guestDevices,
    };
  }, [data, deviceDirectory]);

  // Core testing metrics (no click spam!)
  const metrics = useMemo(() => {
    const events = filtered.events;
    const sessions = filtered.sessions;
    const errors = filtered.errors;
    const feedback = filtered.feedback;

    // 1. Setup completion funnel (unique device/user keys)
    const setupStartedActors = new Set<string>();
    const setupDoneActors = new Set<string>();
    const goalCounts: Record<string, number> = {};

    // 2. Speed vitals (real page loads only)
    const loadTimes: number[] = [];
    const ttfbTimes: number[] = [];
    const domTimes: number[] = [];

    // 3. Unique actors + active calendar days for Day-2+ retention
    const actorDays = new Map<string, Set<string>>();
    const touchActor = (
      username: string | null | undefined,
      deviceId: string | null | undefined,
      ts: string,
    ) => {
      const key = username ? `u:${username}` : deviceId ? `d:${deviceId}` : null;
      if (!key) return;
      let set = actorDays.get(key);
      if (!set) {
        set = new Set();
        actorDays.set(key, set);
      }
      set.add(dayKey(ts));
    };

    for (const e of events) {
      touchActor(e.username, e.device_id, e.created_at);
      const actorKey = e.username ? `u:${e.username}` : e.device_id ? `d:${e.device_id}` : e.id;
      if (e.event_name === "setup_started") setupStartedActors.add(actorKey);
      if (e.event_name === "setup_completed") {
        setupDoneActors.add(actorKey);
        const goal = String(e.properties?.goal ?? "");
        if (goal) goalCounts[goal] = (goalCounts[goal] ?? 0) + 1;
      }
      if (e.event_name === "page_vitals") {
        const ms = Number(e.properties?.loadMs ?? 0);
        const ttfb = Number(e.properties?.ttfbMs ?? 0);
        const dom = Number(e.properties?.domReadyMs ?? 0);
        if (ms > 0) loadTimes.push(ms);
        if (ttfb > 0) ttfbTimes.push(ttfb);
        if (dom > 0) domTimes.push(dom);
      }
    }
    for (const s of sessions) touchActor(s.username, s.device_id, s.created_at);
    for (const er of errors) touchActor(er.username, er.device_id, er.created_at);
    for (const f of feedback) touchActor(f.username, f.device_id, f.created_at);

    const totalActors = actorDays.size;
    const returningActors = Array.from(actorDays.values()).filter((s) => s.size >= 2).length;
    const retentionPct =
      totalActors > 0 ? Math.round((returningActors / totalActors) * 100) : null;

    const setupPct =
      setupStartedActors.size > 0
        ? Math.min(100, Math.round((setupDoneActors.size / setupStartedActors.size) * 100))
        : null;

    const uploadChecks = sessions.filter((s) => s.source === "video").length;
    const cameraChecks = sessions.filter((s) => s.source === "camera").length;
    const zeroRepChecks = sessions.filter(
      (s) => PENALTY_STATIONS.has(s.station_id) && s.total_reps === 0,
    ).length;

    const goodFb = feedback.filter((f) => f.rating === "good").length;
    const badFb = feedback.filter((f) => f.rating === "bad").length;
    const accuracyPct =
      feedback.length > 0 ? Math.round((goodFb / feedback.length) * 100) : null;

    // Browser vs PWA breakdown
    const modeStats = {
      PWA: { sessions: 0, errors: 0, devices: new Set<string>() },
      Browser: { sessions: 0, errors: 0, devices: new Set<string>() },
      Unknown: { sessions: 0, errors: 0, devices: new Set<string>() },
    };
    for (const s of sessions) {
      const m = resolveDisplayMode(undefined, s.device_type);
      modeStats[m].sessions += 1;
      if (s.device_id) modeStats[m].devices.add(s.device_id);
    }
    for (const er of errors) {
      const m = resolveDisplayMode(er.context?.deviceInfo, null);
      modeStats[m].errors += 1;
      if (er.device_id) modeStats[m].devices.add(er.device_id);
    }
    for (const ev of events) {
      const m = resolveDisplayMode(ev.properties?.deviceInfo, ev.device_type);
      if (ev.device_id) modeStats[m].devices.add(ev.device_id);
    }

    // Error code grouping
    const errorCodes = new Map<string, number>();
    let warningCount = 0;
    let criticalCount = 0;
    for (const er of errors) {
      const code = er.error_code || "UNSPECIFIED";
      errorCodes.set(code, (errorCodes.get(code) ?? 0) + 1);
      if (er.severity === "warning") warningCount += 1;
      else criticalCount += 1;
    }

    // Station testing breakdown
    const stationMap = new Map<
      string,
      {
        stationId: string;
        stationName: string;
        isPenalty: boolean;
        sets: number;
        totalReps: number;
        cleanReps: number;
        zeroReps: number;
        goodFb: number;
        badFb: number;
      }
    >();
    for (const s of sessions) {
      let row = stationMap.get(s.station_id);
      if (!row) {
        row = {
          stationId: s.station_id,
          stationName: s.station_name,
          isPenalty: PENALTY_STATIONS.has(s.station_id),
          sets: 0,
          totalReps: 0,
          cleanReps: 0,
          zeroReps: 0,
          goodFb: 0,
          badFb: 0,
        };
        stationMap.set(s.station_id, row);
      }
      row.sets += 1;
      row.totalReps += s.total_reps;
      row.cleanReps += s.clean_reps;
      if (row.isPenalty && s.total_reps === 0) row.zeroReps += 1;
    }
    for (const f of feedback) {
      let row = stationMap.get(f.station_id);
      if (!row) {
        row = {
          stationId: f.station_id,
          stationName: f.station_name,
          isPenalty: PENALTY_STATIONS.has(f.station_id),
          sets: 0,
          totalReps: 0,
          cleanReps: 0,
          zeroReps: 0,
          goodFb: 0,
          badFb: 0,
        };
        stationMap.set(f.station_id, row);
      }
      if (f.rating === "good") row.goodFb += 1;
      else row.badFb += 1;
    }

    const avg = (arr: number[]) =>
      arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;

    return {
      totalActors,
      returningActors,
      retentionPct,
      setupStarted: setupStartedActors.size,
      setupDone: setupDoneActors.size,
      setupPct,
      goalCounts,
      uploadChecks,
      cameraChecks,
      zeroRepChecks,
      goodFb,
      badFb,
      accuracyPct,
      modeStats,
      errorCodes: Array.from(errorCodes.entries()).sort((a, b) => b[1] - a[1]),
      warningCount,
      criticalCount,
      avgLoadMs: avg(loadTimes),
      avgTtfbMs: avg(ttfbTimes),
      avgDomMs: avg(domTimes),
      stations: Array.from(stationMap.values()).sort((a, b) => {
        if (a.isPenalty !== b.isPenalty) return a.isPenalty ? -1 : 1;
        return b.sets - a.sets;
      }),
    };
  }, [filtered]);

  const displayedErrors = useMemo(() => {
    return filtered.errors.filter((er) => {
      if (errorFilter === "error") return er.severity !== "warning";
      if (errorFilter === "warning") return er.severity === "warning";
      if (errorFilter === "pwa") return resolveDisplayMode(er.context?.deviceInfo, null) === "PWA";
      if (errorFilter === "browser")
        return resolveDisplayMode(er.context?.deviceInfo, null) === "Browser";
      return true;
    });
  }, [filtered.errors, errorFilter]);

  const displayedSessions = useMemo(() => {
    return filtered.sessions.filter((s) => {
      if (checkFilter === "zero")
        return PENALTY_STATIONS.has(s.station_id) && s.total_reps === 0;
      if (checkFilter === "flagged") return s.risk_reps > 0 || s.estimated_penalty_sec > 0;
      if (checkFilter === "upload") return s.source === "video";
      if (checkFilter === "camera") return s.source === "camera";
      if (checkFilter === "bad") return false;
      return true;
    });
  }, [filtered.sessions, checkFilter]);

  const displayedFeedback = useMemo(() => {
    if (checkFilter === "bad") return filtered.feedback.filter((f) => f.rating === "bad");
    if (checkFilter === "all") return filtered.feedback;
    return [];
  }, [filtered.feedback, checkFilter]);

  const missingTables = data
    ? Object.entries(data.tablesReady)
        .filter(([, ready]) => !ready)
        .map(([name]) => name)
    : [];

  const copyBadNotes = async () => {
    const bad = filtered.feedback.filter((f) => f.rating === "bad");
    if (bad.length === 0) return;
    const text = bad
      .map(
        (b, i) =>
          `${i + 1}. ${b.station_name} (${actorLabel(b.username, b.device_id)}) [${(b.reason_tags ?? []).join(", ") || "no tags"}] ${b.note || ""}`,
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const runAiSuggest = async () => {
    setAiBusy(true);
    setAiError(null);
    setCfgMsg(null);
    setProposal(null);
    try {
      const res = await fetch("/api/admin/suggest-tweaks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: aiProvider, focusNote }),
      });
      const json = (await res.json().catch(() => ({}))) as AiProposal & {
        error?: string;
      };
      if (!res.ok) {
        setAiError(json.error ?? "AI suggestion failed.");
        return;
      }
      setProposal(json);
    } catch {
      setAiError("Could not reach server.");
    } finally {
      setAiBusy(false);
    }
  };

  const applyProposal = async () => {
    if (!proposal) return;
    setCfgBusy(true);
    setCfgMsg(null);
    setAiError(null);
    try {
      const res = await fetch("/api/admin/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "apply",
          thresholds: proposal.proposedThresholds,
          changeSummary: proposal.changeSummary,
          createdBy: `ai:${proposal.provider}`,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setAiError(json.error ?? "Failed to apply update.");
        return;
      }
      setProposal(null);
      setCfgMsg("Applied live. Athletes receive the updated rules automatically.");
      await loadSnapshot();
    } finally {
      setCfgBusy(false);
    }
  };

  const rollbackConfig = async (versionId: string) => {
    setCfgBusy(true);
    setCfgMsg(null);
    setAiError(null);
    try {
      const res = await fetch("/api/admin/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rollback", versionId }),
      });
      if (res.ok) {
        setCfgMsg("Rolled back cleanly.");
        await loadSnapshot();
      } else {
        setAiError("Rollback failed.");
      }
    } finally {
      setCfgBusy(false);
    }
  };

  const resetConfigDefaults = async () => {
    setCfgBusy(true);
    setCfgMsg(null);
    setAiError(null);
    try {
      const res = await fetch("/api/admin/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      if (res.ok) {
        setCfgMsg("Reset to code defaults.");
        await loadSnapshot();
      } else {
        setAiError("Reset failed.");
      }
    } finally {
      setCfgBusy(false);
    }
  };

  const activeConfig = data?.configs.find((c) => c.is_active) ?? null;

  if (authState !== "authenticated") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f2f2f7] px-4 text-black">
        <div className="ios-card w-full max-w-sm p-6">
          <div className="flex items-center gap-3">
            <FaultFitLogo size={38} variant="dark" />
            <div>
              <p className="font-rounded text-[17px] font-bold tracking-[-0.02em] text-black">
                {BRAND.name} Admin
              </p>
              <p className="flex items-center gap-1 text-[12px] font-medium text-[#8e8e93]">
                <Lock className="h-3 w-3" />
                Protected dashboard
              </p>
            </div>
          </div>

          {authState === "checking" && (
            <p className="mt-6 text-[13px] text-[#6e6e73]">Checking session...</p>
          )}

          {authState === "unconfigured" && (
            <div className="mt-5 space-y-3 text-[13px] leading-relaxed text-[#6e6e73]">
              <p>
                Set{" "}
                <code className="rounded bg-[#f2f2f7] px-1.5 py-0.5 font-mono text-black">
                  ADMIN_DASHBOARD_KEY
                </code>{" "}
                in your environment variables, then redeploy to unlock this dashboard.
              </p>
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#ff0033]"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to app
              </Link>
            </div>
          )}

          {authState === "locked" && (
            <form onSubmit={handleUnlock} className="mt-5 space-y-3">
              <div>
                <label
                  htmlFor="admin-password"
                  className="mb-1.5 block text-[13px] font-medium text-[#6e6e73]"
                >
                  Admin password
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    autoFocus
                    className="w-full rounded-[14px] bg-[#f2f2f7] px-4 py-3 pr-11 text-[16px] text-black outline-none ring-2 ring-transparent transition placeholder:text-[#aeaeb2] focus:ring-[#ff0033]/35"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8e8e93] hover:text-black"
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>
              {authError && (
                <p className="rounded-[12px] bg-[#ff0033]/10 px-3 py-2 text-[13px] font-medium text-[#d9002b]">
                  {authError}
                </p>
              )}
              <button
                type="submit"
                disabled={authBusy}
                className="ios-press h-11 w-full rounded-full bg-[#ff0033] text-[15px] font-semibold text-white disabled:opacity-60"
              >
                {authBusy ? "Unlocking..." : "Unlock Dashboard"}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; count?: number; icon: typeof Activity }> = [
    { id: "overview", label: "Overview", icon: Activity },
    {
      id: "users",
      label: "Users & Devices",
      count: userRollup.list.length + userRollup.guestDevices.length,
      icon: Users,
    },
    { id: "errors", label: "Errors", count: filtered.errors.length, icon: AlertTriangle },
    {
      id: "checks",
      label: "Checks & Feedback",
      count: filtered.sessions.length + filtered.feedback.length,
      icon: CheckCircle2,
    },
    { id: "tuning", label: "AI Tuning", icon: Sliders },
  ];

  return (
    <div className="min-h-screen bg-[#f2f2f7] text-black">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-[#f2f2f7]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              aria-label="Back to app"
              className="ios-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#6e6e73] shadow-[0_1px_4px_rgba(0,0,0,0.06)] hover:text-black"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <FaultFitLogo size={28} variant="dark" />
            <div className="min-w-0">
              <p className="truncate font-rounded text-[15px] font-bold tracking-[-0.02em] text-black">
                {BRAND.name} Admin
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-[#6e6e73] shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:inline-flex">
              <Database className="h-3 w-3" />
              {data?.storage === "supabase" ? "Supabase" : "Memory"}
            </span>
            <button
              type="button"
              onClick={loadSnapshot}
              disabled={loading}
              className="ios-press inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-semibold text-black shadow-[0_1px_3px_rgba(0,0,0,0.05)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleLock}
              aria-label="Lock dashboard"
              className="ios-press inline-flex h-8 items-center gap-1.5 rounded-full bg-black px-3 text-[12px] font-semibold text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 pb-16 pt-5 sm:px-6">
        {missingTables.length > 0 && (
          <div className="rounded-[18px] bg-[#ff0033]/10 px-4 py-3 text-[13px] font-medium text-[#d9002b]">
            Missing Supabase tables: {missingTables.join(", ")}
          </div>
        )}

        {/* Filter bar + Navigation Tabs */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
            {tabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`ios-press inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition ${
                    active
                      ? "bg-black text-white"
                      : "bg-white text-[#6e6e73] shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:text-black"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                  {typeof item.count === "number" && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                        active ? "bg-white/20 text-white" : "bg-[#f2f2f7] text-[#6e6e73]"
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              aria-label="Filter by tester or device"
              className="h-9 rounded-full bg-white px-3.5 text-[13px] font-medium text-black shadow-[0_1px_2px_rgba(0,0,0,0.05)] outline-none"
            >
              <option value="all">All testers &amp; devices</option>
              <option value="accounts">Signed-in accounts only</option>
              <option value="guests">Guests only</option>
              {userRollup.list.map((u) => (
                <option key={u.username} value={u.username}>
                  @{u.username}
                </option>
              ))}
              {userRollup.guestDevices.map((d) => (
                <option key={d.deviceId} value={`dev:${d.deviceId}`}>
                  guest:{d.deviceId.slice(-6)} ({d.deviceType})
                </option>
              ))}
            </select>
            {userFilter !== "all" && (
              <button
                type="button"
                onClick={() => setUserFilter("all")}
                className="text-[12px] font-semibold text-[#ff0033]"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* OVERVIEW TAB */}
        {tab === "overview" && (
          <div className="space-y-4">
            {/* 4 Testing KPIs */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="ios-card p-5">
                <p className="text-[12px] font-medium text-[#6e6e73]">Setup Completion</p>
                <p className="font-rounded mt-1 text-[32px] font-bold tracking-[-0.03em] text-black tabular-nums">
                  {metrics.setupPct !== null ? `${metrics.setupPct}%` : "—"}
                </p>
                <p className="mt-1 text-[12px] text-[#8e8e93]">
                  {metrics.setupDone} finished / {metrics.setupStarted} started
                </p>
              </div>

              <div className="ios-card p-5">
                <p className="text-[12px] font-medium text-[#6e6e73]">Checks Run</p>
                <p className="font-rounded mt-1 text-[32px] font-bold tracking-[-0.03em] text-black tabular-nums">
                  {filtered.sessions.length}
                </p>
                <p className="mt-1 text-[12px] text-[#8e8e93]">
                  {metrics.uploadChecks} upload · {metrics.cameraChecks} live
                  {metrics.zeroRepChecks > 0 && (
                    <span className="ml-1 font-semibold text-[#ff0033]">
                      · {metrics.zeroRepChecks} zero-rep
                    </span>
                  )}
                </p>
              </div>

              <div className="ios-card p-5">
                <p className="text-[12px] font-medium text-[#6e6e73]">Accuracy Rating</p>
                <p
                  className={`font-rounded mt-1 text-[32px] font-bold tracking-[-0.03em] tabular-nums ${
                    metrics.accuracyPct === null
                      ? "text-black"
                      : metrics.accuracyPct >= 80
                        ? "text-[#1b7f36]"
                        : "text-[#ff0033]"
                  }`}
                >
                  {metrics.accuracyPct !== null ? `${metrics.accuracyPct}%` : "—"}
                </p>
                <p className="mt-1 text-[12px] text-[#8e8e93]">
                  {metrics.goodFb} good ·{" "}
                  <span className={metrics.badFb > 0 ? "font-semibold text-[#ff0033]" : ""}>
                    {metrics.badFb} bad
                  </span>
                </p>
              </div>

              <div className="ios-card p-5">
                <p className="text-[12px] font-medium text-[#6e6e73]">Day-2+ Return</p>
                <p className="font-rounded mt-1 text-[32px] font-bold tracking-[-0.03em] text-black tabular-nums">
                  {metrics.retentionPct !== null ? `${metrics.retentionPct}%` : "—"}
                </p>
                <p className="mt-1 text-[12px] text-[#8e8e93]">
                  {metrics.returningActors} of {metrics.totalActors} active testers
                </p>
              </div>
            </div>

            {/* Reliability strip: PWA vs Browser, Speed, Errors */}
            <div className="grid gap-3 md:grid-cols-3">
              <div className="ios-card p-5">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-semibold text-black">PWA vs Browser</p>
                  <Smartphone className="h-4 w-4 text-[#8e8e93]" />
                </div>
                <div className="mt-3 space-y-2 text-[13px]">
                  {(["PWA", "Browser"] as const).map((m) => (
                    <div key={m} className="flex items-center justify-between rounded-[12px] bg-[#f2f2f7] px-3 py-2">
                      <span className="font-semibold text-black">{m === "PWA" ? "Home Screen" : "Browser"}</span>
                      <span className="tabular-nums text-[#6e6e73]">
                        {metrics.modeStats[m].devices.size} dev · {metrics.modeStats[m].sessions} sets ·{" "}
                        <span className={metrics.modeStats[m].errors > 0 ? "font-semibold text-[#ff0033]" : ""}>
                          {metrics.modeStats[m].errors} err
                        </span>
                      </span>
                    </div>
                  ))}
                  {metrics.modeStats.Unknown.sessions + metrics.modeStats.Unknown.errors > 0 && (
                    <p className="text-[11px] text-[#8e8e93]">
                      +{metrics.modeStats.Unknown.sessions} older sets / {metrics.modeStats.Unknown.errors} errors before mode tracking
                    </p>
                  )}
                </div>
              </div>

              <div className="ios-card p-5">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-semibold text-black">Page Load Speed</p>
                  <Monitor className="h-4 w-4 text-[#8e8e93]" />
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div className="rounded-[12px] bg-[#f2f2f7] p-2.5 text-center">
                    <p className="text-[11px] text-[#8e8e93]">TTFB</p>
                    <p className="font-rounded mt-0.5 text-[16px] font-bold tabular-nums text-black">
                      {metrics.avgTtfbMs ? `${metrics.avgTtfbMs}ms` : "—"}
                    </p>
                  </div>
                  <div className="rounded-[12px] bg-[#f2f2f7] p-2.5 text-center">
                    <p className="text-[11px] text-[#8e8e93]">DOM</p>
                    <p className="font-rounded mt-0.5 text-[16px] font-bold tabular-nums text-black">
                      {metrics.avgDomMs ? `${metrics.avgDomMs}ms` : "—"}
                    </p>
                  </div>
                  <div className="rounded-[12px] bg-[#f2f2f7] p-2.5 text-center">
                    <p className="text-[11px] text-[#8e8e93]">Load</p>
                    <p className="font-rounded mt-0.5 text-[16px] font-bold tabular-nums text-black">
                      {metrics.avgLoadMs ? `${metrics.avgLoadMs}ms` : "—"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="ios-card p-5">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-semibold text-black">Errors &amp; Alerts</p>
                  <AlertTriangle
                    className={`h-4 w-4 ${metrics.criticalCount > 0 ? "text-[#ff0033]" : "text-[#8e8e93]"}`}
                  />
                </div>
                <p className="font-rounded mt-2 text-[28px] font-bold tabular-nums text-black">
                  {filtered.errors.length}
                </p>
                <p className="text-[12px] text-[#8e8e93]">
                  {metrics.criticalCount} errors · {metrics.warningCount} warnings
                </p>
                {metrics.errorCodes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab("errors")}
                    className="mt-2.5 text-[12px] font-semibold text-[#ff0033]"
                  >
                    Top: {metrics.errorCodes[0][0]} ({metrics.errorCodes[0][1]}) →
                  </button>
                )}
              </div>
            </div>

            {/* Station Health Table */}
            <div className="ios-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-3.5">
                <h2 className="text-[15px] font-semibold text-black">Station Test Health</h2>
                <span className="text-[12px] text-[#8e8e93]">
                  {activeConfig ? `Rules v${activeConfig.version}` : "Default rules"}
                </span>
              </div>
              {metrics.stations.length === 0 ? (
                <p className="px-5 py-8 text-center text-[13px] text-[#8e8e93]">
                  No station checks recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-black/[0.05] bg-[#f9f9fb] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#8e8e93]">
                        <th className="px-5 py-2.5">Station</th>
                        <th className="px-4 py-2.5">Type</th>
                        <th className="px-4 py-2.5 text-right">Sets</th>
                        <th className="px-4 py-2.5 text-right">Clean %</th>
                        <th className="px-4 py-2.5 text-right">0-Rep</th>
                        <th className="px-5 py-2.5 text-right">Ratings</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05]">
                      {metrics.stations.map((st) => {
                        const cleanPct =
                          st.isPenalty && st.totalReps > 0
                            ? Math.round((st.cleanReps / st.totalReps) * 100)
                            : null;
                        return (
                          <tr key={st.stationId}>
                            <td className="px-5 py-3 font-semibold text-black">{st.stationName}</td>
                            <td className="px-4 py-3">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  st.isPenalty
                                    ? "bg-[#ff0033]/10 text-[#d9002b]"
                                    : "bg-[#f2f2f7] text-[#6e6e73]"
                                }`}
                              >
                                {st.isPenalty ? "Penalty Check" : "Form Tips"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-black">{st.sets}</td>
                            <td className="px-4 py-3 text-right tabular-nums text-black">
                              {cleanPct !== null ? `${cleanPct}%` : "—"}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums">
                              {st.isPenalty ? (
                                <span className={st.zeroReps > 0 ? "font-bold text-[#ff0033]" : "text-[#8e8e93]"}>
                                  {st.zeroReps}
                                </span>
                              ) : (
                                <span className="text-[#c7c7cc]">—</span>
                              )}
                            </td>
                            <td className="px-5 py-3 text-right tabular-nums">
                              <span className="text-[#1b7f36]">{st.goodFb}</span>
                              <span className="mx-1 text-[#c7c7cc]">/</span>
                              <span className={st.badFb > 0 ? "font-semibold text-[#ff0033]" : "text-[#8e8e93]"}>
                                {st.badFb}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Selected Goals (from new setup flow) */}
            {Object.keys(metrics.goalCounts).length > 0 && (
              <div className="ios-card px-5 py-4">
                <p className="text-[13px] font-semibold text-black">Athlete Goals (from Setup)</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {Object.entries(metrics.goalCounts).map(([g, count]) => (
                    <span
                      key={g}
                      className="rounded-full bg-[#f2f2f7] px-3 py-1 text-[12px] font-semibold text-black"
                    >
                      {g === "time"
                        ? "Improve time"
                        : g === "form"
                          ? "Form corrections"
                          : "Overall training"}
                      : <span className="tabular-nums text-[#ff0033]">{count}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* USERS & DEVICES TAB */}
        {tab === "users" && (
          <div className="space-y-4">
            <div className="ios-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-3.5">
                <h2 className="text-[15px] font-semibold text-black">
                  Signed-In Accounts ({userRollup.list.length})
                </h2>
              </div>
              {userRollup.list.length === 0 ? (
                <p className="px-5 py-8 text-center text-[13px] text-[#8e8e93]">
                  No signed-in accounts yet.
                </p>
              ) : (
                <div className="divide-y divide-black/[0.05]">
                  {userRollup.list.map((u) => (
                    <div
                      key={u.username}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <ActorChip username={u.username} />
                          <span className="truncate text-[13px] text-[#6e6e73]">{u.email}</span>
                          {Array.from(u.modes).map((m) => (
                            <ModeBadge key={m} mode={m} />
                          ))}
                          {u.activeDays.size >= 2 && (
                            <span className="rounded-full bg-[#34c759]/12 px-2 py-0.5 text-[10px] font-semibold text-[#1b7f36]">
                              {u.activeDays.size}d returning
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[12px] text-[#8e8e93]">
                          {u.deviceIds.size} device{u.deviceIds.size === 1 ? "" : "s"} ·{" "}
                          {u.sessions} sets · {u.feedback} ratings
                          {u.badFeedback > 0 ? ` (${u.badFeedback} bad)` : ""} ·{" "}
                          <span className={u.errors > 0 ? "font-semibold text-[#ff0033]" : ""}>
                            {u.errors} errors
                          </span>
                          {u.lastSeen ? ` · active ${timeAgo(u.lastSeen)}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUserFilter(u.username);
                          setTab("checks");
                        }}
                        className="ios-press rounded-full bg-[#f2f2f7] px-3.5 py-1.5 text-[12px] font-semibold text-black"
                      >
                        Inspect
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="ios-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-3.5">
                <h2 className="text-[15px] font-semibold text-black">
                  Guest Devices ({userRollup.guestDevices.length})
                </h2>
              </div>
              {userRollup.guestDevices.length === 0 ? (
                <p className="px-5 py-8 text-center text-[13px] text-[#8e8e93]">
                  No guest devices recorded.
                </p>
              ) : (
                <div className="divide-y divide-black/[0.05]">
                  {userRollup.guestDevices.map((d) => (
                    <div
                      key={d.deviceId}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <ActorChip deviceId={d.deviceId} />
                          <span className="text-[13px] font-medium text-black">{d.summary}</span>
                          {Array.from(d.modes).map((m) => (
                            <ModeBadge key={m} mode={m} />
                          ))}
                          {d.activeDays.size >= 2 && (
                            <span className="rounded-full bg-[#34c759]/12 px-2 py-0.5 text-[10px] font-semibold text-[#1b7f36]">
                              {d.activeDays.size}d returning
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[12px] text-[#8e8e93]">
                          {d.sessions} sets · {d.feedback} ratings ·{" "}
                          <span className={d.errors > 0 ? "font-semibold text-[#ff0033]" : ""}>
                            {d.errors} errors
                          </span>
                          {d.timezone ? ` · ${d.timezone}` : ""} · last seen {timeAgo(d.lastSeen)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUserFilter(`dev:${d.deviceId}`);
                          setTab("errors");
                        }}
                        className="ios-press rounded-full bg-[#f2f2f7] px-3.5 py-1.5 text-[12px] font-semibold text-black"
                      >
                        Inspect
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ERRORS TAB */}
        {tab === "errors" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", "All"],
                  ["error", "Errors"],
                  ["warning", "Warnings"],
                  ["pwa", "Home Screen (PWA)"],
                  ["browser", "Browser"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setErrorFilter(id)}
                  className={`ios-press rounded-full px-3 py-1.5 text-[12px] font-semibold ${
                    errorFilter === id
                      ? "bg-[#ff0033] text-white"
                      : "bg-white text-[#6e6e73] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {metrics.errorCodes.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {metrics.errorCodes.map(([code, count]) => (
                  <span
                    key={code}
                    className="rounded-full bg-white px-3 py-1 font-mono text-[11px] font-medium text-black shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                  >
                    {code}: <span className="font-bold text-[#ff0033]">{count}</span>
                  </span>
                ))}
              </div>
            )}

            {displayedErrors.length === 0 ? (
              <div className="ios-card p-10 text-center text-[13px] text-[#8e8e93]">
                No matching errors logged.
              </div>
            ) : (
              displayedErrors.map((err) => {
                const mode = resolveDisplayMode(err.context?.deviceInfo, null);
                const devDir = err.device_id ? deviceDirectory.get(err.device_id) : null;
                const devSummary = formatDeviceSummary(err.context?.deviceInfo, devDir?.summary);
                const hasCtx = Object.keys(err.context ?? {}).length > 0;
                return (
                  <article key={err.id} className="ios-card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            err.severity === "warning"
                              ? "bg-[#ff9f0a]/15 text-[#9a5b00]"
                              : "bg-[#ff0033]/12 text-[#d9002b]"
                          }`}
                        >
                          {err.error_code || err.severity}
                        </span>
                        <ActorChip username={err.username} deviceId={err.device_id} />
                        <ModeBadge mode={mode} />
                      </div>
                      <span className="text-[11px] text-[#8e8e93]">
                        {new Date(err.created_at).toLocaleString()}
                      </span>
                    </div>

                    <p className="mt-2 text-[14px] font-medium text-black">{err.message}</p>
                    <p className="mt-1 text-[12px] text-[#8e8e93]">{devSummary}</p>

                    {hasCtx && (
                      <details className="mt-2.5">
                        <summary className="inline-flex cursor-pointer items-center gap-1 text-[12px] font-medium text-[#6e6e73] hover:text-black">
                          <ChevronDown className="h-3.5 w-3.5" />
                          Details
                        </summary>
                        <pre className="mt-2 overflow-x-auto rounded-[12px] bg-[#f2f2f7] p-3 font-mono text-[11px] text-[#454440]">
                          {JSON.stringify(err.context, null, 2)}
                        </pre>
                      </details>
                    )}
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* CHECKS & FEEDBACK TAB */}
        {tab === "checks" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["all", "All"],
                    ["zero", "0-Rep bugs"],
                    ["flagged", "Flagged"],
                    ["upload", "Upload"],
                    ["camera", "Live camera"],
                    ["bad", "Bad ratings"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCheckFilter(id)}
                    className={`ios-press rounded-full px-3 py-1.5 text-[12px] font-semibold ${
                      checkFilter === id
                        ? "bg-black text-white"
                        : "bg-white text-[#6e6e73] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {filtered.feedback.some((f) => f.rating === "bad") && (
                <button
                  type="button"
                  onClick={copyBadNotes}
                  className="ios-press inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-semibold text-black shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#34c759]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy bad notes"}
                </button>
              )}
            </div>

            {displayedFeedback.length > 0 && (
              <div className="space-y-2.5">
                <h2 className="px-1 text-[13px] font-semibold text-[#6e6e73]">
                  Tester Feedback ({displayedFeedback.length})
                </h2>
                {displayedFeedback.map((f) => {
                  const devDir = f.device_id ? deviceDirectory.get(f.device_id) : null;
                  return (
                    <article key={f.id} className="ios-card p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              f.rating === "good"
                                ? "bg-[#34c759]/12 text-[#1b7f36]"
                                : "bg-[#ff0033]/12 text-[#d9002b]"
                            }`}
                          >
                            {f.rating === "good" ? (
                              <ThumbsUp className="h-3 w-3" />
                            ) : (
                              <ThumbsDown className="h-3 w-3" />
                            )}
                            {f.rating === "good" ? "Good" : "Bad"}
                          </span>
                          <span className="text-[14px] font-semibold text-black">
                            {f.station_name}
                          </span>
                          <ActorChip username={f.username} deviceId={f.device_id} />
                          {f.reason_tags?.map((t) => (
                            <span
                              key={t}
                              className="rounded-full bg-[#f2f2f7] px-2 py-0.5 text-[11px] font-medium text-[#6e6e73]"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                        <span className="text-[11px] text-[#8e8e93]">
                          {new Date(f.created_at).toLocaleString()}
                        </span>
                      </div>
                      {f.note && <p className="mt-2 text-[14px] text-black">{f.note}</p>}
                      {devDir && <p className="mt-1 text-[12px] text-[#8e8e93]">{devDir.summary}</p>}
                    </article>
                  );
                })}
              </div>
            )}

            {checkFilter !== "bad" && (
              <div className="space-y-2.5">
                <h2 className="px-1 text-[13px] font-semibold text-[#6e6e73]">
                  Analyzed Checks ({displayedSessions.length})
                </h2>
                {displayedSessions.length === 0 ? (
                  <div className="ios-card p-10 text-center text-[13px] text-[#8e8e93]">
                    No matching checks recorded yet.
                  </div>
                ) : (
                  displayedSessions.map((s) => {
                    const isPenalty = PENALTY_STATIONS.has(s.station_id);
                    const isZeroBug = isPenalty && s.total_reps === 0;
                    const mode = resolveDisplayMode(undefined, s.device_type);
                    const devDir = s.device_id ? deviceDirectory.get(s.device_id) : null;
                    return (
                      <article
                        key={s.id}
                        className="ios-card flex flex-wrap items-center justify-between gap-3 p-4"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-[15px] font-semibold text-black">{s.station_name}</p>
                            <ActorChip username={s.username} deviceId={s.device_id} />
                            <ModeBadge mode={mode} />
                            <span className="rounded-full bg-[#f2f2f7] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#6e6e73]">
                              {s.source}
                            </span>
                          </div>
                          <p className="mt-1 text-[12px] text-[#8e8e93]">
                            {s.duration_sec}s · {devDir?.summary ?? s.device_type ?? "Unknown device"} ·{" "}
                            {new Date(s.created_at).toLocaleString()}
                          </p>
                        </div>

                        <span
                          className={`rounded-full px-3 py-1 text-[12px] font-semibold tabular-nums ${
                            isZeroBug
                              ? "bg-[#ff0033] text-white"
                              : s.risk_reps > 0 || s.estimated_penalty_sec > 0
                                ? "bg-[#ff0033]/12 text-[#d9002b]"
                                : "bg-[#f2f2f7] text-black"
                          }`}
                        >
                          {isZeroBug
                            ? "0 reps (check)"
                            : isPenalty
                              ? `${s.clean_reps}/${s.total_reps} clean`
                              : "Form tips"}
                        </span>
                      </article>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {/* AI TUNING TAB */}
        {tab === "tuning" && (
          <div className="space-y-4">
            <div className="ios-card space-y-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-bold text-black">
                    AI Threshold Review
                  </h2>
                  <p className="mt-1 text-[13px] text-[#6e6e73]">
                    Reads recent athlete feedback and checks, suggests safe bounded adjustments, and waits for your approval before going live.
                  </p>
                </div>
                <span className="rounded-full bg-[#f2f2f7] px-3 py-1 text-[12px] font-semibold text-black">
                  {activeConfig ? `Live: v${activeConfig.version}` : "Live: defaults"}
                </span>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  value={aiProvider}
                  onChange={(e) =>
                    setAiProvider(e.target.value as "auto" | "gemini" | "anthropic")
                  }
                  className="h-10 rounded-[12px] bg-[#f2f2f7] px-3 text-[13px] font-medium text-black outline-none"
                >
                  <option value="auto">Auto (Gemini / Claude)</option>
                  <option value="gemini">Gemini</option>
                  <option value="anthropic">Anthropic Claude</option>
                </select>
                <input
                  type="text"
                  value={focusNote}
                  onChange={(e) => setFocusNote(e.target.value)}
                  placeholder="Optional note (e.g. Wall Balls too strict on 45° angle)"
                  className="h-10 flex-1 rounded-[12px] bg-[#f2f2f7] px-3.5 text-[14px] text-black outline-none placeholder:text-[#8e8e93]"
                />
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={runAiSuggest}
                  className="ios-press inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-black px-5 text-[13px] font-semibold text-white disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {aiBusy ? "Analyzing..." : "Suggest Tweaks"}
                </button>
              </div>

              {aiError && (
                <p className="rounded-[12px] bg-[#ff0033]/10 px-3.5 py-2.5 text-[13px] font-medium text-[#d9002b]">
                  {aiError}
                </p>
              )}
              {cfgMsg && (
                <p className="rounded-[12px] bg-[#34c759]/12 px-3.5 py-2.5 text-[13px] font-medium text-[#1b7f36]">
                  {cfgMsg}
                </p>
              )}

              {proposal && (
                <div className="space-y-3 rounded-[18px] bg-[#f2f2f7] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[14px] font-semibold text-black">
                      {proposal.changeSummary}
                    </p>
                    <span className="font-mono text-[11px] text-[#6e6e73]">
                      {proposal.provider} · {proposal.model}
                    </span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-[#454440]">
                    {proposal.rationale}
                  </p>
                  {proposal.stationNotes.length > 0 && (
                    <ul className="list-disc space-y-1 pl-4 text-[13px] text-[#6e6e73]">
                      {proposal.stationNotes.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  )}

                  {proposal.diffs.length === 0 ? (
                    <p className="text-[13px] font-medium text-[#6e6e73]">
                      No numeric changes recommended right now.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-[14px] bg-white">
                      <table className="w-full text-left text-[12px]">
                        <thead>
                          <tr className="border-b border-black/[0.06] text-[10px] font-semibold uppercase text-[#8e8e93]">
                            <th className="px-3.5 py-2">Setting</th>
                            <th className="px-3.5 py-2">Current</th>
                            <th className="px-3.5 py-2">Proposed</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/[0.05] font-mono">
                          {proposal.diffs.map((d) => (
                            <tr key={d.path}>
                              <td className="px-3.5 py-2 text-black">{d.path}</td>
                              <td className="px-3.5 py-2 text-[#8e8e93]">{d.before}</td>
                              <td className="px-3.5 py-2 font-bold text-[#ff0033]">{d.after}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {proposal.diffs.length > 0 && (
                      <button
                        type="button"
                        disabled={cfgBusy}
                        onClick={applyProposal}
                        className="ios-press rounded-full bg-[#ff0033] px-5 py-2 text-[13px] font-semibold text-white disabled:opacity-60"
                      >
                        {cfgBusy ? "Applying..." : "Approve & Push Live"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setProposal(null)}
                      className="ios-press rounded-full bg-white px-5 py-2 text-[13px] font-semibold text-black"
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="ios-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-3">
                <h3 className="text-[14px] font-semibold text-black">Version History</h3>
                <button
                  type="button"
                  disabled={cfgBusy}
                  onClick={resetConfigDefaults}
                  className="ios-press inline-flex items-center gap-1 rounded-full bg-[#f2f2f7] px-3 py-1 text-[12px] font-semibold text-black disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset defaults
                </button>
              </div>

              {(data?.configs.length ?? 0) === 0 ? (
                <p className="mt-3 text-[13px] text-[#8e8e93]">
                  Using built-in code defaults. Approve an AI suggestion above to create version 1.
                </p>
              ) : (
                <ul className="mt-1 divide-y divide-black/[0.05]">
                  {(data?.configs ?? []).map((c) => (
                    <li
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 text-[13px]"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-black">v{c.version}</span>
                          {c.is_active && (
                            <span className="rounded-full bg-[#ff0033] px-2 py-0.5 text-[10px] font-bold text-white">
                              Active
                            </span>
                          )}
                          <span className="font-medium text-black">{c.change_summary}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#8e8e93]">
                          {c.created_by} · {new Date(c.created_at).toLocaleString()}
                        </p>
                      </div>
                      {!c.is_active && (
                        <button
                          type="button"
                          disabled={cfgBusy}
                          onClick={() => rollbackConfig(c.id)}
                          className="ios-press rounded-full bg-[#f2f2f7] px-3 py-1 text-[12px] font-semibold text-black disabled:opacity-50"
                        >
                          Rollback
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
