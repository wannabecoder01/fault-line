"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Monitor,
  MousePointerClick,
  RefreshCw,
  RotateCcw,
  Sliders,
  Smartphone,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Users,
} from "lucide-react";
import { FaultLineLogo } from "@/components/FaultLineLogo";
import type { CoachThresholds, ThresholdDiffItem } from "@/lib/coach-thresholds";

interface DeviceInfoPayload {
  deviceType?: string;
  os?: string;
  browser?: string;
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

type AdminTab = "analytics" | "users" | "errors" | "sessions" | "feedback" | "tuning";

const USER_CHIP_PALETTES = [
  "border-[#D20A2E]/20 bg-[#D20A2E]/[0.02] text-[#9b0822]",
  "border-[#1d4ed8]/30 bg-[#1d4ed8]/[0.06] text-[#1e3a8a]",
  "border-[#0f766e]/30 bg-[#0f766e]/[0.06] text-[#115e59]",
  "border-[#b45309]/30 bg-[#b45309]/[0.07] text-[#92400e]",
  "border-[#6d28d9]/30 bg-[#6d28d9]/[0.06] text-[#4c1d95]",
  "border-[#141413]/25 bg-[#141413]/[0.06] text-[#141413]",
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function getActorBadgeClass(username?: string | null): string {
  if (!username) {
    return "border border-dashed border-[#c9c5bc] bg-[#fafaf8] text-[#686762]";
  }
  return `border ${USER_CHIP_PALETTES[hashString(username) % USER_CHIP_PALETTES.length]}`;
}

function actorLabel(username?: string | null, deviceId?: string | null): string {
  if (username) return `@${username}`;
  if (deviceId) return `guest:${deviceId.slice(-6)}`;
  return "guest";
}

function formatDeviceMeta(info?: DeviceInfoPayload | null, fallback?: string | null): string {
  if (info?.summary) return info.summary;
  if (info?.deviceType || info?.browser || info?.os) {
    return [info.deviceType, info.os, info.browser, info.screen]
      .filter(Boolean)
      .join(" · ");
  }
  return fallback || "Unknown device";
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
  const [tab, setTab] = useState<AdminTab>("analytics");
  const [userFilter, setUserFilter] = useState<string>("all");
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

  // Map every deviceId -> best known device summary across events/errors/sessions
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
        users: Set<string>;
        events: number;
        sessions: number;
        errors: number;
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
      let row = map.get(deviceId);
      if (!row) {
        row = {
          deviceId,
          summary: formatDeviceMeta(info, fallbackType),
          deviceType: info?.deviceType ?? fallbackType ?? "Unknown",
          os: info?.os ?? null,
          browser: info?.browser ?? null,
          screen: info?.screen ?? null,
          timezone: info?.timezone ?? null,
          users: new Set(),
          events: 0,
          sessions: 0,
          errors: 0,
          lastSeen: ts,
        };
        map.set(deviceId, row);
      } else {
        if (info?.summary) row.summary = info.summary;
        if (info?.os && !row.os) row.os = info.os;
        if (info?.browser && !row.browser) row.browser = info.browser;
        if (info?.screen && !row.screen) row.screen = info.screen;
        if (info?.timezone && !row.timezone) row.timezone = info.timezone;
        if (ts > row.lastSeen) row.lastSeen = ts;
      }
      if (username) row.users.add(username);
      if (kind === "event") row.events += 1;
      if (kind === "session") row.sessions += 1;
      if (kind === "error") row.errors += 1;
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
      if (userFilter === "guests") return !row.username;
      if (userFilter.startsWith("dev:")) return row.device_id === userFilter.slice(4);
      return row.username === userFilter;
    },
    [userFilter],
  );

  const filtered = useMemo(() => {
    return {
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
        devices: Set<string>;
        deviceIds: Set<string>;
        sessions: number;
        feedback: number;
        errors: number;
      }
    >();

    for (const p of profiles) {
      byUsername.set(p.username, {
        username: p.username,
        displayName: p.display_name,
        email: p.email,
        createdAt: p.created_at,
        devices: new Set(),
        deviceIds: new Set(),
        sessions: 0,
        feedback: 0,
        errors: 0,
      });
    }

    for (const s of data?.sessions ?? []) {
      if (!s.username) continue;
      const u = byUsername.get(s.username);
      if (u) {
        u.sessions += 1;
        if (s.device_type) u.devices.add(s.device_type);
        if (s.device_id) u.deviceIds.add(s.device_id);
      }
    }
    for (const f of data?.feedback ?? []) {
      if (!f.username) continue;
      const u = byUsername.get(f.username);
      if (u) {
        u.feedback += 1;
        if (f.device_id) u.deviceIds.add(f.device_id);
      }
    }
    for (const e of data?.errors ?? []) {
      if (!e.username) continue;
      const u = byUsername.get(e.username);
      if (u) {
        u.errors += 1;
        if (e.device_id) u.deviceIds.add(e.device_id);
      }
    }
    for (const ev of data?.events ?? []) {
      if (!ev.username) continue;
      const u = byUsername.get(ev.username);
      if (u) {
        if (ev.device_type) u.devices.add(ev.device_type);
        if (ev.device_id) u.deviceIds.add(ev.device_id);
      }
    }

    const guestDevices = Array.from(deviceDirectory.values())
      .filter((d) => d.users.size === 0)
      .sort((a, b) => (b.lastSeen > a.lastSeen ? 1 : -1));

    return {
      list: Array.from(byUsername.values()).sort((a, b) => b.sessions - a.sessions),
      guestDevices,
    };
  }, [data, deviceDirectory]);

  const stats = useMemo(() => {
    const events = filtered.events;
    const feedback = filtered.feedback;

    const deviceCounts = new Map<string, number>();
    const loadTimes: number[] = [];
    const ttfbTimes: number[] = [];
    const domReadyTimes: number[] = [];
    let signedInEvents = 0;
    let guestEvents = 0;

    for (const e of events) {
      if (e.username) signedInEvents += 1;
      else guestEvents += 1;

      const label =
        e.properties?.deviceInfo?.deviceType && e.properties?.deviceInfo?.browser
          ? `${e.properties.deviceInfo.deviceType} · ${e.properties.deviceInfo.browser}`
          : e.device_type;
      if (label) {
        deviceCounts.set(label, (deviceCounts.get(label) ?? 0) + 1);
      }
      if (e.event_name === "page_vitals") {
        const ms = Number(e.properties?.loadMs ?? 0);
        const ttfb = Number(e.properties?.ttfbMs ?? 0);
        const dom = Number(e.properties?.domReadyMs ?? 0);
        if (ms > 0) loadTimes.push(ms);
        if (ttfb > 0) ttfbTimes.push(ttfb);
        if (dom > 0) domReadyTimes.push(dom);
      }
    }

    const avg = (arr: number[]) =>
      arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;

    const goodFb = feedback.filter((f) => f.rating === "good").length;
    const positiveRate =
      feedback.length > 0 ? Math.round((goodFb / feedback.length) * 100) : null;

    return {
      devices: Array.from(deviceCounts.entries()).sort((a, b) => b[1] - a[1]),
      avgLoadMs: avg(loadTimes),
      avgTtfbMs: avg(ttfbTimes),
      avgDomMs: avg(domReadyTimes),
      signedInEvents,
      guestEvents,
      positiveRate,
    };
  }, [filtered]);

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
      setCfgMsg("Applied live! Athletes receive the updated rules automatically.");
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
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f7f7f4] px-4 text-[#141413]">
        <div className="w-full max-w-sm rounded-xl border border-[#e6e4de] bg-white p-6">
          <div className="flex items-center gap-2.5">
            <FaultLineLogo size={32} variant="dark" />
            <div>
              <p className="text-sm font-semibold tracking-tight text-[#141413]">
                Fault Line Admin
              </p>
              <p className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8d8c86]">
                <Lock className="h-2.5 w-2.5" />
                Protected Dashboard
              </p>
            </div>
          </div>

            {authState === "checking" && (
              <p className="mt-6 text-xs text-[#686762]">Checking session...</p>
            )}

            {authState === "unconfigured" && (
              <div className="mt-5 space-y-3 text-xs leading-relaxed text-[#454440]">
                <p>
                  Set{" "}
                  <code className="rounded bg-[#eeece6] px-1.5 py-0.5 font-mono">
                    ADMIN_DASHBOARD_KEY
                  </code>{" "}
                  in your environment variables, then redeploy or restart to unlock this dashboard.
                </p>
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#141413] hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to app
                </Link>
              </div>
            )}

            {authState === "locked" && (
              <form onSubmit={handleUnlock} className="mt-5 space-y-3">
                <div>
                  <label
                    htmlFor="admin-password"
                    className="mb-1.5 block font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#686762]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoFocus
                      autoComplete="current-password"
                      placeholder="Enter admin password"
                      className="w-full rounded-lg border border-[#d6d3cb] bg-[#fafaf8] px-3.5 py-2.5 pr-10 text-sm outline-none transition focus:border-[#D20A2E] focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8d8c86] hover:text-[#141413]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {authError && (
                  <p className="rounded-lg border border-[#D20A2E]/30 bg-[#D20A2E]/5 px-3 py-2 text-xs text-[#a80824]">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy || !password.trim()}
                  className="w-full rounded-lg bg-[#141413] px-4 py-2.5 text-xs font-semibold tracking-wide text-white transition hover:bg-[#D20A2E] disabled:opacity-60"
                >
                  {authBusy ? "Checking..." : "Unlock Dashboard"}
                </button>

                <div className="pt-2 text-center">
                  <Link
                    href="/"
                    className="inline-flex items-center gap-1.5 text-[11px] text-[#686762] hover:text-[#141413]"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    Back to Fault Line
                  </Link>
                </div>
              </form>
            )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f7f7f4] text-[#141413]">
      <header className="sticky top-0 z-30 border-b border-[#e6e4de] bg-[#f7f7f4]/90 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              App
            </Link>
            <div className="flex items-center gap-2">
              <FaultLineLogo size={26} variant="dark" />
              <span className="text-[15px] font-semibold tracking-tight text-[#141413]">
                Fault Line
              </span>
              <span className="rounded-sm bg-[#141413] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-white">
                Admin
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-md border border-[#e6e4de] bg-white px-2.5 py-1 font-mono text-[10px] font-medium text-[#52514c] sm:inline-flex">
              <Database className="h-3 w-3" />
              {data?.storage === "supabase" ? "Supabase" : "Memory"}
            </span>
            <button
              type="button"
              onClick={loadSnapshot}
              disabled={loading}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] transition hover:border-[#141413] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleLock}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#52514c] transition hover:border-[#D20A2E] hover:text-[#D20A2E]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {data?.storage === "supabase" && missingTables.length > 0 && (
          <div className="mb-6 rounded-xl border border-[#D20A2E]/30 bg-white px-4 py-3 text-xs leading-relaxed text-[#3d3c38]">
            <strong className="text-[#D20A2E]">Tables pending setup:</strong>{" "}
            <code className="font-mono">{missingTables.join(", ")}</code>. Run{" "}
            <code className="rounded bg-[#eeece6] px-1.5 py-0.5 font-mono">
              supabase/schema.sql
            </code>{" "}
            in Supabase SQL Editor.
          </div>
        )}

        {/* KPI Vitals Row */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
            <div className="flex items-center justify-between text-[#686762]">
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                Clicks &amp; Events
              </span>
              <MousePointerClick className="h-4 w-4 text-[#141413]" />
            </div>
            <p className="mt-2 font-mono text-3xl font-semibold text-[#141413] tabular-nums">
              {filtered.events.length}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
              {stats.avgLoadMs !== null ? `Avg load ${stats.avgLoadMs} ms` : "No vitals yet"}
            </p>
          </div>

          <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
            <div className="flex items-center justify-between text-[#686762]">
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                Users / Devices
              </span>
              <Users className="h-4 w-4 text-[#141413]" />
            </div>
            <p className="mt-2 font-mono text-3xl font-semibold text-[#141413] tabular-nums">
              {userRollup.list.length}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
              {userRollup.guestDevices.length} guest device(s)
            </p>
          </div>

          <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
            <div className="flex items-center justify-between text-[#686762]">
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                Error Logs
              </span>
              <AlertTriangle
                className={`h-4 w-4 ${filtered.errors.length > 0 ? "text-[#D20A2E]" : "text-[#141413]"}`}
              />
            </div>
            <p
              className={`mt-2 font-mono text-3xl font-semibold tabular-nums ${
                filtered.errors.length > 0 ? "text-[#D20A2E]" : "text-[#141413]"
              }`}
            >
              {filtered.errors.length}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
              {filtered.sessions.length} sessions logged
            </p>
          </div>

          <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
            <div className="flex items-center justify-between text-[#686762]">
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                Positive Rating
              </span>
              <Activity className="h-4 w-4 text-[#141413]" />
            </div>
            <p className="mt-2 font-mono text-3xl font-semibold text-[#141413] tabular-nums">
              {stats.positiveRate !== null ? `${stats.positiveRate}%` : "—"}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
              {filtered.feedback.length} total ratings
            </p>
          </div>
        </section>

        {/* Tab Bar + User/Device Filter */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {(
              [
                { id: "analytics", label: "Analytics", icon: BarChart3 },
                { id: "users", label: `Users (${userRollup.list.length})`, icon: Users },
                { id: "errors", label: `Errors (${filtered.errors.length})`, icon: AlertTriangle },
                { id: "sessions", label: `Sessions (${filtered.sessions.length})`, icon: CheckCircle2 },
                { id: "feedback", label: `Feedback (${filtered.feedback.length})`, icon: ThumbsUp },
                { id: "tuning", label: "Tuning (AI)", icon: Sliders },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition ${
                  tab === id
                    ? "border-[#141413] bg-[#141413] text-white"
                    : "border-[#e6e4de] bg-white text-[#52514c] hover:border-[#141413] hover:text-[#141413]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {tab !== "users" && tab !== "tuning" && (
              <select
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                className="h-8 rounded-lg border border-[#d6d3cb] bg-white px-2.5 text-xs outline-none focus:border-[#D20A2E]"
              >
                <option value="all">All users &amp; guests</option>
                <option value="guests">Guests only</option>
                {userRollup.list.map((u) => (
                  <option key={u.username} value={u.username}>
                    User: @{u.displayName}
                  </option>
                ))}
                {userRollup.guestDevices.slice(0, 15).map((d) => (
                  <option key={d.deviceId} value={`dev:${d.deviceId}`}>
                    Guest: {d.deviceId.slice(-6)} ({d.deviceType})
                  </option>
                ))}
              </select>
            )}
            {tab === "feedback" && filtered.feedback.some((f) => f.rating === "bad") && (
              <button
                type="button"
                onClick={copyBadNotes}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] hover:border-[#141413]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied!" : "Copy bad notes"}
              </button>
            )}
          </div>
        </div>

        {/* Tab Content */}
        <section className="mt-5">
          {tab === "analytics" && (
            <div className="space-y-5">
              {/* Focused on Device Info, User vs Guest Split, and Web Vitals (Event Breakdown & Top Stations removed) */}
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
                  <div className="flex items-center justify-between text-[#686762]">
                    <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                      Devices &amp; Browsers
                    </h2>
                    <Smartphone className="h-3.5 w-3.5 text-[#D20A2E]" />
                  </div>
                  <ul className="mt-3 space-y-2.5 text-xs">
                    {stats.devices.length === 0 ? (
                      <li className="text-[#8d8c86]">No devices tracked yet.</li>
                    ) : (
                      stats.devices.slice(0, 8).map(([device, count]) => (
                        <li key={device} className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-[#141413]">{device}</span>
                            <span className="font-mono text-[#686762]">{count}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-[#eeece6]">
                            <div
                              className="h-full rounded-full bg-[#141413]"
                              style={{
                                width: `${Math.min(
                                  100,
                                  (count / (stats.devices[0]?.[1] || 1)) * 100,
                                )}%`,
                              }}
                            />
                          </div>
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
                  <div className="flex items-center justify-between text-[#686762]">
                    <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                      User vs Guest Activity
                    </h2>
                    <Users className="h-3.5 w-3.5 text-[#141413]" />
                  </div>
                  {(() => {
                    const total = Math.max(1, stats.signedInEvents + stats.guestEvents);
                    const signedPct = Math.round((stats.signedInEvents / total) * 100);
                    return (
                      <div className="mt-4 space-y-3">
                        <div className="flex h-2.5 overflow-hidden rounded-full bg-[#eeece6]">
                          <div
                            className="h-full bg-[#D20A2E] transition-all"
                            style={{ width: `${signedPct}%` }}
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div className="rounded-lg border border-[#e6e4de] bg-[#fafaf8] p-3">
                            <p className="font-mono text-[10px] uppercase text-[#686762]">
                              Signed-in
                            </p>
                            <p className="mt-1 font-mono text-lg font-semibold text-[#141413]">
                              {stats.signedInEvents}
                            </p>
                            <p className="font-mono text-[10px] text-[#D20A2E]">
                              {userRollup.list.length} account(s)
                            </p>
                          </div>
                          <div className="rounded-lg border border-dashed border-[#d6d3cb] bg-[#fafaf8] p-3">
                            <p className="font-mono text-[10px] uppercase text-[#686762]">
                              Guests
                            </p>
                            <p className="mt-1 font-mono text-lg font-semibold text-[#141413]">
                              {stats.guestEvents}
                            </p>
                            <p className="font-mono text-[10px] text-[#8d8c86]">
                              {userRollup.guestDevices.length} device(s)
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
                  <div className="flex items-center justify-between text-[#686762]">
                    <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                      Page Vitals
                    </h2>
                    <Monitor className="h-3.5 w-3.5 text-[#141413]" />
                  </div>
                  <dl className="mt-3 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-[#f0efe9] pb-2">
                      <dt className="text-[#686762]">Avg Total Load</dt>
                      <dd className="font-mono font-semibold text-[#141413]">
                        {stats.avgLoadMs !== null ? `${stats.avgLoadMs} ms` : "—"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-[#f0efe9] pb-2">
                      <dt className="text-[#686762]">Avg Server (TTFB)</dt>
                      <dd className="font-mono font-semibold text-[#141413]">
                        {stats.avgTtfbMs !== null ? `${stats.avgTtfbMs} ms` : "—"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-[#686762]">Avg DOM Ready</dt>
                      <dd className="font-mono font-semibold text-[#141413]">
                        {stats.avgDomMs !== null ? `${stats.avgDomMs} ms` : "—"}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
                <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#686762]">
                  Recent Events &amp; Device Info
                </h2>
                <div className="mt-3 max-h-96 divide-y divide-[#f0efe9] overflow-y-auto">
                  {filtered.events.length === 0 ? (
                    <p className="py-4 text-xs text-[#8d8c86]">No matching events yet.</p>
                  ) : (
                    filtered.events.slice(0, 60).map((evt) => {
                      const devDir = evt.device_id ? deviceDirectory.get(evt.device_id) : null;
                      const devText = formatDeviceMeta(
                        evt.properties?.deviceInfo,
                        devDir?.summary ?? evt.device_type,
                      );
                      return (
                        <div
                          key={evt.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium ${getActorBadgeClass(evt.username)}`}
                            >
                              {actorLabel(evt.username, evt.device_id)}
                            </span>
                            <span className="rounded-sm bg-[#eeece6] px-2 py-0.5 font-mono text-[10px] font-medium text-[#141413]">
                              {evt.event_name}
                            </span>
                            {evt.station_id && (
                              <span className="text-[#52514c]">{evt.station_id}</span>
                            )}
                            <span className="font-mono text-[10px] text-[#8d8c86]">
                              {devText}
                              {evt.device_id ? ` · #${evt.device_id.slice(-6)}` : ""}
                            </span>
                            {evt.event_name === "page_vitals" && (
                              <span className="font-mono text-[10px] font-medium text-[#D20A2E]">
                                {String(evt.properties?.loadMs ?? "?")}ms
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-[#8d8c86]">
                            {new Date(evt.created_at).toLocaleTimeString()}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "users" && (
            <div className="space-y-5">
              <div className="overflow-x-auto rounded-xl border border-[#e6e4de] bg-white">
                <div className="border-b border-[#f0efe9] px-5 py-3">
                  <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#686762]">
                    Registered Accounts ({userRollup.list.length})
                  </h2>
                </div>
                {userRollup.list.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#8d8c86]">
                    No registered athletes yet. Users can sign up directly from the app header.
                  </div>
                ) : (
                  <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#e6e4de] bg-[#fafaf8] font-mono text-[10px] uppercase tracking-[0.08em] text-[#686762]">
                        <th className="px-4 py-3">User</th>
                        <th className="px-3 py-3">Email</th>
                        <th className="px-3 py-3">Devices</th>
                        <th className="px-3 py-3">Sets</th>
                        <th className="px-3 py-3">FB</th>
                        <th className="px-3 py-3">Errors</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0efe9]">
                      {userRollup.list.map((u) => {
                        const devDetails = Array.from(u.deviceIds)
                          .map((id) => {
                            const d = deviceDirectory.get(id);
                            return d ? `${d.summary} (#${id.slice(-6)})` : `#${id.slice(-6)}`;
                          })
                          .slice(0, 3);
                        return (
                          <tr key={u.username}>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ${getActorBadgeClass(u.username)}`}
                              >
                                @{u.displayName}
                              </span>
                            </td>
                            <td className="px-3 py-3 font-mono text-[11px] text-[#686762]">
                              {u.email}
                            </td>
                            <td className="px-3 py-3 font-mono text-[10px] text-[#52514c]">
                              {devDetails.length > 0
                                ? devDetails.join(" · ")
                                : u.devices.size > 0
                                  ? Array.from(u.devices).join(", ")
                                  : "—"}
                            </td>
                            <td className="px-3 py-3 font-mono">{u.sessions}</td>
                            <td className="px-3 py-3 font-mono">{u.feedback}</td>
                            <td
                              className={`px-3 py-3 font-mono ${u.errors > 0 ? "text-[#D20A2E] font-medium" : ""}`}
                            >
                              {u.errors}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setUserFilter(u.username);
                                  setTab("sessions");
                                }}
                                className="rounded-md border border-[#d6d3cb] bg-white px-2.5 py-1 font-mono text-[10px] hover:border-[#141413]"
                              >
                                View logs
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Guest Devices Directory */}
              <div className="overflow-x-auto rounded-xl border border-[#e6e4de] bg-white">
                <div className="border-b border-[#f0efe9] px-5 py-3">
                  <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#686762]">
                    Guest Devices ({userRollup.guestDevices.length})
                  </h2>
                </div>
                {userRollup.guestDevices.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#8d8c86]">
                    No anonymous guest devices tracked yet.
                  </div>
                ) : (
                  <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#e6e4de] bg-[#fafaf8] font-mono text-[10px] uppercase tracking-[0.08em] text-[#686762]">
                        <th className="px-4 py-3">Device ID</th>
                        <th className="px-3 py-3">Device Info</th>
                        <th className="px-3 py-3">Events</th>
                        <th className="px-3 py-3">Sets</th>
                        <th className="px-3 py-3">Last Seen</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f0efe9]">
                      {userRollup.guestDevices.slice(0, 25).map((d) => (
                        <tr key={d.deviceId}>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block rounded-md px-2 py-0.5 font-mono text-[10px] ${getActorBadgeClass(null)}`}
                            >
                              guest:{d.deviceId.slice(-6)}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-mono text-[11px] text-[#52514c]">
                            {d.summary}
                            {d.timezone ? ` · ${d.timezone}` : ""}
                          </td>
                          <td className="px-3 py-3 font-mono">{d.events}</td>
                          <td className="px-3 py-3 font-mono">{d.sessions}</td>
                          <td className="px-3 py-3 font-mono text-[10px] text-[#8d8c86]">
                            {new Date(d.lastSeen).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setUserFilter(`dev:${d.deviceId}`);
                                setTab("analytics");
                              }}
                              className="rounded-md border border-[#d6d3cb] bg-white px-2.5 py-1 font-mono text-[10px] hover:border-[#141413]"
                            >
                              Filter
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {tab === "errors" && (
            <div className="space-y-3">
              {filtered.errors.length === 0 ? (
                <div className="rounded-xl border border-[#e6e4de] bg-white p-8 text-center text-xs text-[#8d8c86]">
                  No errors logged yet.
                </div>
              ) : (
                filtered.errors.map((err) => {
                  const devDir = err.device_id ? deviceDirectory.get(err.device_id) : null;
                  const devText = formatDeviceMeta(
                    err.context?.deviceInfo,
                    devDir?.summary ?? (typeof err.context?.deviceType === "string" ? err.context.deviceType : null),
                  );
                  return (
                    <article
                      key={err.id}
                      className="rounded-xl border border-[#e6e4de] bg-white p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-sm bg-[#D20A2E] px-2.5 py-0.5 font-mono text-[10px] font-medium text-white">
                            {err.error_code || "ERROR"}
                          </span>
                          <span className="rounded-sm bg-[#eeece6] px-2.5 py-0.5 font-mono text-[10px] text-[#52514c]">
                            {err.source}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium ${getActorBadgeClass(err.username)}`}
                          >
                            {actorLabel(err.username, err.device_id)}
                          </span>
                          <span className="font-mono text-[10px] text-[#8d8c86]">
                            {devText}
                            {err.device_id ? ` · #${err.device_id.slice(-6)}` : ""}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-[#8d8c86]">
                          {new Date(err.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-2 text-sm font-medium text-[#141413]">{err.message}</p>
                      {Object.keys(err.context ?? {}).length > 0 && (
                        <pre className="mt-3 overflow-x-auto rounded-lg border border-[#f0efe9] bg-[#fafaf8] p-3 font-mono text-[11px] text-[#52514c]">
                          {JSON.stringify(err.context, null, 2)}
                        </pre>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {tab === "sessions" && (
            <div className="space-y-3">
              {filtered.sessions.length === 0 ? (
                <div className="rounded-xl border border-[#e6e4de] bg-white p-8 text-center text-xs text-[#8d8c86]">
                  No analyzed sessions saved yet.
                </div>
              ) : (
                filtered.sessions.map((s) => {
                  const devDir = s.device_id ? deviceDirectory.get(s.device_id) : null;
                  const devText = devDir?.summary ?? s.device_type ?? "Unknown device";
                  return (
                    <article
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6e4de] bg-white p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#141413]">
                            {s.station_name}
                          </p>
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium ${getActorBadgeClass(s.username)}`}
                          >
                            {actorLabel(s.username, s.device_id)}
                          </span>
                        </div>
                        <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
                          {s.source} · {s.duration_sec}s · {devText}
                          {s.device_id ? ` · #${s.device_id.slice(-6)}` : ""} ·{" "}
                          {new Date(s.created_at).toLocaleString()}
                        </p>
                      </div>
                      <span
                        className={`rounded-md px-3 py-1 font-mono text-xs font-medium ${
                          s.estimated_penalty_sec > 0
                            ? "bg-[#D20A2E]/10 text-[#a80824]"
                            : "bg-[#eeece6] text-[#141413]"
                        }`}
                      >
                        {s.total_reps > 0
                          ? `${s.clean_reps} clean / ${s.risk_reps} check`
                          : "Efficiency check"}
                      </span>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {tab === "feedback" && (
            <div className="space-y-3">
              {filtered.feedback.length === 0 ? (
                <div className="rounded-xl border border-[#e6e4de] bg-white p-8 text-center text-xs text-[#8d8c86]">
                  No ratings yet.
                </div>
              ) : (
                filtered.feedback.map((f) => {
                  const devDir = f.device_id ? deviceDirectory.get(f.device_id) : null;
                  return (
                    <article
                      key={f.id}
                      className="rounded-xl border border-[#e6e4de] bg-white p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                              f.rating === "good"
                                ? "bg-[#eeece6] text-[#454440]"
                                : "bg-[#141413] text-white shadow-[inset_0_-2px_0_#D20A2E]"
                            }`}
                          >
                            {f.rating === "good" ? (
                              <ThumbsUp className="h-3 w-3" />
                            ) : (
                              <ThumbsDown className="h-3 w-3" />
                            )}
                            {f.rating === "good" ? "Good" : "Needs work"}
                          </span>
                          <span className="text-xs font-semibold text-[#141413]">
                            {f.station_name}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-medium ${getActorBadgeClass(f.username)}`}
                          >
                            {actorLabel(f.username, f.device_id)}
                          </span>
                          {devDir && (
                            <span className="font-mono text-[10px] text-[#8d8c86]">
                              {devDir.summary}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-[#8d8c86]">
                          {new Date(f.created_at).toLocaleString()}
                        </span>
                      </div>
                      {f.note && <p className="mt-2 text-xs text-[#3d3c38]">{f.note}</p>}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {tab === "tuning" && (
            <div className="space-y-5">
              <div className="space-y-4 rounded-xl border border-[#e6e4de] bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#141413]">
                      AI Threshold Review (Human-in-the-Loop)
                    </h2>
                    <p className="mt-1 text-xs text-[#686762]">
                      Reads recent athlete feedback and session summaries, proposes safe bounded tweaks, and lets you approve before anything goes live. No redeploy needed.
                    </p>
                  </div>
                  <span className="rounded-md border border-[#e6e4de] bg-[#fafaf8] px-2.5 py-1 font-mono text-[10px] font-medium text-[#141413]">
                    {activeConfig ? `Live: v${activeConfig.version}` : "Live: code defaults"}
                  </span>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <select
                    value={aiProvider}
                    onChange={(e) =>
                      setAiProvider(e.target.value as "auto" | "gemini" | "anthropic")
                    }
                    className="h-9 rounded-lg border border-[#d6d3cb] bg-white px-3 text-xs outline-none focus:border-[#D20A2E]"
                  >
                    <option value="auto">Auto (Gemini / Claude)</option>
                    <option value="gemini">Gemini</option>
                    <option value="anthropic">Anthropic Claude</option>
                  </select>
                  <input
                    type="text"
                    value={focusNote}
                    onChange={(e) => setFocusNote(e.target.value)}
                    placeholder="Optional note (e.g. Wall Balls still slightly too strict on 45° angle)"
                    className="h-9 flex-1 rounded-lg border border-[#d6d3cb] bg-[#fafaf8] px-3 text-xs outline-none focus:border-[#D20A2E] focus:bg-white"
                  />
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={runAiSuggest}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-medium text-white transition hover:bg-[#D20A2E] disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {aiBusy ? "Analyzing..." : "Suggest Tweaks"}
                  </button>
                </div>

                {aiError && (
                  <p className="rounded-lg border border-[#D20A2E]/30 bg-[#D20A2E]/5 px-3 py-2 text-xs text-[#a80824]">
                    {aiError}
                  </p>
                )}
                {cfgMsg && (
                  <p className="rounded-lg border border-[#e6e4de] bg-[#fafaf8] px-3 py-2 text-xs font-medium text-[#141413]">
                    {cfgMsg}
                  </p>
                )}

                {proposal && (
                  <div className="space-y-3 rounded-xl border border-[#141413] bg-[#fafaf8] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#141413]">
                        {proposal.changeSummary}
                      </p>
                      <span className="font-mono text-[10px] text-[#686762]">
                        {proposal.provider} · {proposal.model}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#454440]">
                      {proposal.rationale}
                    </p>
                    {proposal.stationNotes.length > 0 && (
                      <ul className="list-disc space-y-1 pl-4 text-xs text-[#52514c]">
                        {proposal.stationNotes.map((n, i) => (
                          <li key={i}>{n}</li>
                        ))}
                      </ul>
                    )}

                    {proposal.diffs.length === 0 ? (
                      <p className="text-xs font-medium text-[#52514c]">
                        AI recommended no numeric changes right now — current rules look balanced.
                      </p>
                    ) : (
                      <div className="overflow-x-auto rounded-lg border border-[#e6e4de] bg-white">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#e6e4de] bg-[#fafaf8] font-mono text-[10px] uppercase text-[#686762]">
                              <th className="px-3 py-2">Setting</th>
                              <th className="px-3 py-2">Current</th>
                              <th className="px-3 py-2">Proposed</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#f0efe9] font-mono text-[11px]">
                            {proposal.diffs.map((d) => (
                              <tr key={d.path}>
                                <td className="px-3 py-2 text-[#141413]">{d.path}</td>
                                <td className="px-3 py-2 text-[#686762]">{d.before}</td>
                                <td className="px-3 py-2 font-semibold text-[#D20A2E]">
                                  {d.after}
                                </td>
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
                          className="rounded-lg bg-[#D20A2E] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#a80824] disabled:opacity-60"
                        >
                          {cfgBusy ? "Applying..." : "Approve & Push Live"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setProposal(null)}
                        className="rounded-lg border border-[#d6d3cb] bg-white px-4 py-2 text-xs font-medium text-[#52514c] hover:text-[#141413]"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f0efe9] pb-3">
                  <h3 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#686762]">
                    Threshold Version History
                  </h3>
                  <button
                    type="button"
                    disabled={cfgBusy}
                    onClick={resetConfigDefaults}
                    className="inline-flex items-center gap-1 rounded-md border border-[#d6d3cb] bg-white px-2.5 py-1 font-mono text-[10px] hover:border-[#141413] disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset defaults
                  </button>
                </div>

                {(data?.configs.length ?? 0) === 0 ? (
                  <p className="mt-3 text-xs text-[#8d8c86]">
                    Using built-in code defaults. Approve an AI suggestion above to create version 1.
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-[#f0efe9]">
                    {(data?.configs ?? []).map((c) => (
                      <li
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-[#141413]">
                              v{c.version}
                            </span>
                            {c.is_active && (
                              <span className="rounded-sm bg-[#D20A2E] px-1.5 py-0.5 font-mono text-[9px] uppercase text-white">
                                Active
                              </span>
                            )}
                            <span className="font-medium text-[#141413]">
                              {c.change_summary}
                            </span>
                          </div>
                          <p className="mt-0.5 font-mono text-[10px] text-[#8d8c86]">
                            {c.created_by} · {new Date(c.created_at).toLocaleString()}
                          </p>
                        </div>
                        {!c.is_active && (
                          <button
                            type="button"
                            disabled={cfgBusy}
                            onClick={() => rollbackConfig(c.id)}
                            className="rounded-md border border-[#d6d3cb] bg-white px-2.5 py-1 font-mono text-[10px] hover:border-[#141413] disabled:opacity-50"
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
        </section>
      </main>
    </div>
  );
}
