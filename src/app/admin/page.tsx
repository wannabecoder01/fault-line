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
  MousePointerClick,
  RefreshCw,
  Smartphone,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";

interface ErrorLogRow {
  id: string;
  created_at: string;
  source: string;
  severity: string;
  error_code: string | null;
  message: string;
  context: Record<string, unknown>;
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
}

interface FeedbackRow {
  id: string;
  created_at: string;
  station_id: string;
  station_name: string;
  rating: "good" | "bad";
  reason_tags: string[];
  note: string | null;
}

interface EventRow {
  id: string;
  created_at: string;
  event_name: string;
  session_id: string | null;
  page_path: string;
  station_id: string | null;
  device_type: string | null;
  properties: Record<string, unknown>;
}

interface AdminSnapshot {
  storage: "supabase" | "memory";
  tablesReady: {
    error_logs: boolean;
    hyrox_sessions: boolean;
    hyrox_feedback: boolean;
    analytics_events: boolean;
  };
  errors: ErrorLogRow[];
  sessions: SessionRow[];
  feedback: FeedbackRow[];
  events: EventRow[];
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
  const [tab, setTab] = useState<"analytics" | "errors" | "sessions" | "feedback">(
    "analytics",
  );
  const [copied, setCopied] = useState(false);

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

  const stats = useMemo(() => {
    const events = data?.events ?? [];
    const feedback = data?.feedback ?? [];

    const eventCounts = new Map<string, number>();
    const stationCounts = new Map<string, number>();
    const deviceCounts = new Map<string, number>();
    const loadTimes: number[] = [];

    for (const e of events) {
      eventCounts.set(e.event_name, (eventCounts.get(e.event_name) ?? 0) + 1);
      if (e.station_id) {
        stationCounts.set(e.station_id, (stationCounts.get(e.station_id) ?? 0) + 1);
      }
      if (e.device_type) {
        deviceCounts.set(e.device_type, (deviceCounts.get(e.device_type) ?? 0) + 1);
      }
      if (e.event_name === "page_vitals") {
        const ms = Number(e.properties?.loadMs ?? 0);
        if (ms > 0) loadTimes.push(ms);
      }
    }

    const avgLoadMs =
      loadTimes.length > 0
        ? Math.round(loadTimes.reduce((a, b) => a + b, 0) / loadTimes.length)
        : null;

    const goodFb = feedback.filter((f) => f.rating === "good").length;
    const positiveRate =
      feedback.length > 0 ? Math.round((goodFb / feedback.length) * 100) : null;

    return {
      topEvents: Array.from(eventCounts.entries()).sort((a, b) => b[1] - a[1]),
      topStations: Array.from(stationCounts.entries()).sort((a, b) => b[1] - a[1]),
      devices: Array.from(deviceCounts.entries()).sort((a, b) => b[1] - a[1]),
      avgLoadMs,
      positiveRate,
    };
  }, [data]);

  const missingTables = data
    ? Object.entries(data.tablesReady)
        .filter(([, ready]) => !ready)
        .map(([name]) => name)
    : [];

  const copyBadNotes = async () => {
    const bad = (data?.feedback ?? []).filter((f) => f.rating === "bad");
    if (bad.length === 0) return;
    const text = bad
      .map(
        (b, i) =>
          `${i + 1}. ${b.station_name} [${(b.reason_tags ?? []).join(", ") || "no tags"}] ${b.note || ""}`,
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  if (authState !== "authenticated") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f7f7f4] px-4 text-[#141413]">
        <div className="w-full max-w-sm rounded-xl border border-[#e6e4de] bg-white p-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#141413] text-white">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold tracking-tight text-[#141413]">
                Fault Line Admin
              </p>
              <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#8d8c86]">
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
                Set <code className="rounded bg-[#f1f0ec] px-1.5 py-0.5 font-mono">ADMIN_DASHBOARD_KEY</code>{" "}
                in your environment variables (Vercel project settings and local{" "}
                <code className="rounded bg-[#f1f0ec] px-1.5 py-0.5 font-mono">.env.local</code>), then
                redeploy or restart to unlock this dashboard.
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
                    className="w-full rounded-md border border-[#d6d3cb] bg-[#fafaf8] px-3.5 py-2.5 pr-10 text-sm outline-none focus:border-[#141413]"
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
                <p className="rounded-md border border-[#d6d3cb] bg-[#f7f7f4] px-3 py-2 text-xs text-[#141413]">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authBusy || !password.trim()}
                className="w-full rounded-md bg-[#141413] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-[#2a2a28] disabled:opacity-60"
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
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              App
            </Link>
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-semibold tracking-tight text-[#141413]">
                Fault Line
              </span>
              <span className="rounded-sm bg-[#141413] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-white">
                Admin
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-sm border border-[#e6e4de] bg-white px-2.5 py-1 font-mono text-[10px] font-medium text-[#52514c] sm:inline-flex">
              <Database className="h-3 w-3" />
              {data?.storage === "supabase" ? "Supabase" : "Memory"}
            </span>
            <button
              type="button"
              onClick={loadSnapshot}
              disabled={loading}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] transition hover:border-[#141413] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleLock}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#52514c] transition hover:border-[#141413] hover:text-[#141413]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Lock
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {data?.storage === "supabase" && missingTables.length > 0 && (
          <div className="mb-6 rounded-lg border border-[#d6d3cb] bg-white px-4 py-3 text-xs leading-relaxed text-[#3d3c38]">
            <strong className="text-[#141413]">Tables pending setup in Supabase:</strong>{" "}
            <code className="font-mono">{missingTables.join(", ")}</code>. Run{" "}
            <code className="rounded bg-[#f1f0ec] px-1.5 py-0.5 font-mono">
              supabase/schema.sql
            </code>{" "}
            in your Supabase SQL Editor to persist them permanently.
          </div>
        )}

        {/* KPI Vitals Row */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
            <div className="flex items-center justify-between text-[#686762]">
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                Clicks & Events
              </span>
              <MousePointerClick className="h-4 w-4 text-[#141413]" />
            </div>
            <p className="mt-2 font-mono text-3xl font-semibold text-[#141413] tabular-nums">
              {data?.events.length ?? 0}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
              {stats.avgLoadMs !== null
                ? `Avg load ${stats.avgLoadMs} ms`
                : "No vitals yet"}
            </p>
          </div>

          <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
            <div className="flex items-center justify-between text-[#686762]">
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                Sessions
              </span>
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <p className="mt-2 font-mono text-3xl font-semibold text-[#141413] tabular-nums">
              {data?.sessions.length ?? 0}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
              Completed checks
            </p>
          </div>

          <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
            <div className="flex items-center justify-between text-[#686762]">
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                Error Logs
              </span>
              <AlertTriangle className="h-4 w-4 text-[#141413]" />
            </div>
            <p className="mt-2 font-mono text-3xl font-semibold text-[#141413] tabular-nums">
              {data?.errors.length ?? 0}
            </p>
            <p className="mt-1 font-mono text-[10px] text-[#8d8c86]">
              Client & server issues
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
              {data?.feedback.length ?? 0} total ratings
            </p>
          </div>
        </section>

        {/* Tab Bar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "analytics", label: `Analytics (${data?.events.length ?? 0})`, icon: BarChart3 },
                { id: "errors", label: `Errors (${data?.errors.length ?? 0})`, icon: AlertTriangle },
                { id: "sessions", label: `Sessions (${data?.sessions.length ?? 0})`, icon: CheckCircle2 },
                { id: "feedback", label: `Feedback (${data?.feedback.length ?? 0})`, icon: ThumbsUp },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-medium transition ${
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

          {tab === "feedback" && (data?.feedback.some((f) => f.rating === "bad") ?? false) && (
            <button
              type="button"
              onClick={copyBadNotes}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] hover:border-[#141413]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied!" : "Copy bad notes"}
            </button>
          )}
        </div>

        {/* Tab Content */}
        <section className="mt-5">
          {tab === "analytics" && (
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
                  <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#686762]">
                    Event Breakdown
                  </h2>
                  <ul className="mt-3 space-y-2 text-xs">
                    {stats.topEvents.length === 0 ? (
                      <li className="text-[#8d8c86]">No events recorded yet.</li>
                    ) : (
                      stats.topEvents.slice(0, 8).map(([name, count]) => (
                        <li key={name} className="space-y-1">
                          <div className="flex justify-between">
                            <span className="font-mono text-[#141413]">{name}</span>
                            <span className="font-mono text-[#686762]">{count}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-xs bg-[#f1f0ec]">
                            <div
                              className="h-full bg-[#141413]"
                              style={{
                                width: `${Math.min(
                                  100,
                                  (count / (stats.topEvents[0]?.[1] || 1)) * 100,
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
                  <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#686762]">
                    Top Stations
                  </h2>
                  <ul className="mt-3 space-y-2 text-xs">
                    {stats.topStations.length === 0 ? (
                      <li className="text-[#8d8c86]">No station clicks yet.</li>
                    ) : (
                      stats.topStations.slice(0, 8).map(([name, count]) => (
                        <li key={name} className="flex items-center justify-between">
                          <span className="text-[#141413]">{name}</span>
                          <span className="rounded-sm bg-[#f1f0ec] px-2 py-0.5 font-mono text-[10px] font-medium">
                            {count}
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>

                <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
                  <div className="flex items-center justify-between text-[#686762]">
                    <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em]">
                      Devices
                    </h2>
                    <Smartphone className="h-3.5 w-3.5" />
                  </div>
                  <ul className="mt-3 space-y-2 text-xs">
                    {stats.devices.length === 0 ? (
                      <li className="text-[#8d8c86]">No devices tracked yet.</li>
                    ) : (
                      stats.devices.map(([device, count]) => (
                        <li key={device} className="flex items-center justify-between">
                          <span className="text-[#141413]">{device}</span>
                          <span className="font-mono text-[#686762]">{count}</span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </div>

              <div className="rounded-xl border border-[#e6e4de] bg-white p-5">
                <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#686762]">
                  Recent Events & Web Vitals
                </h2>
                <div className="mt-3 max-h-96 divide-y divide-[#f0efe9] overflow-y-auto">
                  {(data?.events ?? []).length === 0 ? (
                    <p className="py-4 text-xs text-[#8d8c86]">
                      Use the main app to see real clicks and load vitals appear here.
                    </p>
                  ) : (
                    (data?.events ?? []).slice(0, 40).map((evt) => (
                      <div
                        key={evt.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-sm bg-[#f1f0ec] px-2 py-0.5 font-mono text-[10px] font-medium text-[#141413]">
                            {evt.event_name}
                          </span>
                          {evt.station_id && (
                            <span className="text-[#52514c]">{evt.station_id}</span>
                          )}
                          {evt.device_type && (
                            <span className="text-[11px] text-[#8d8c86]">
                              · {evt.device_type}
                            </span>
                          )}
                          {evt.event_name === "page_vitals" && (
                            <span className="font-mono text-[10px] text-[#52514c]">
                              load {String(evt.properties?.loadMs ?? "?")}ms · ttfb{" "}
                              {String(evt.properties?.ttfbMs ?? "?")}ms
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-[#8d8c86]">
                          {new Date(evt.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === "errors" && (
            <div className="space-y-3">
              {(data?.errors ?? []).length === 0 ? (
                <div className="rounded-xl border border-[#e6e4de] bg-white p-8 text-center text-xs text-[#8d8c86]">
                  No errors logged yet.
                </div>
              ) : (
                (data?.errors ?? []).map((err) => (
                  <article
                    key={err.id}
                    className="rounded-xl border border-[#e6e4de] bg-white p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-sm bg-[#141413] px-2.5 py-0.5 font-mono text-[10px] font-medium text-white">
                          {err.error_code || "ERROR"}
                        </span>
                        <span className="rounded-sm bg-[#f1f0ec] px-2.5 py-0.5 font-mono text-[10px] text-[#52514c]">
                          {err.source}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[#8d8c86]">
                        {new Date(err.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium text-[#141413]">
                      {err.message}
                    </p>
                    {Object.keys(err.context ?? {}).length > 0 && (
                      <pre className="mt-3 overflow-x-auto rounded-lg border border-[#f0efe9] bg-[#fafaf8] p-3 font-mono text-[11px] text-[#52514c]">
                        {JSON.stringify(err.context, null, 2)}
                      </pre>
                    )}
                  </article>
                ))
              )}
            </div>
          )}

          {tab === "sessions" && (
            <div className="space-y-3">
              {(data?.sessions ?? []).length === 0 ? (
                <div className="rounded-xl border border-[#e6e4de] bg-white p-8 text-center text-xs text-[#8d8c86]">
                  No analyzed sessions saved yet.
                </div>
              ) : (
                (data?.sessions ?? []).map((s) => (
                  <article
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6e4de] bg-white p-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#141413]">
                        {s.station_name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#8d8c86]">
                        {s.source} · {s.duration_sec}s · {s.device_type || "device"} ·{" "}
                        {new Date(s.created_at).toLocaleString()}
                      </p>
                    </div>
                    <span className="rounded-sm bg-[#f1f0ec] px-3 py-1 font-mono text-xs font-medium text-[#141413]">
                      {s.total_reps > 0
                        ? `${s.clean_reps} clean / ${s.risk_reps} risk`
                        : "Efficiency check"}
                    </span>
                  </article>
                ))
              )}
            </div>
          )}

          {tab === "feedback" && (
            <div className="space-y-3">
              {(data?.feedback ?? []).length === 0 ? (
                <div className="rounded-xl border border-[#e6e4de] bg-white p-8 text-center text-xs text-[#8d8c86]">
                  No ratings yet.
                </div>
              ) : (
                (data?.feedback ?? []).map((f) => (
                  <article
                    key={f.id}
                    className="rounded-xl border border-[#e6e4de] bg-white p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-0.5 font-mono text-[10px] font-medium ${
                            f.rating === "good"
                              ? "bg-[#f1f0ec] text-[#454440]"
                              : "bg-[#141413] text-white"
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
                      </div>
                      <span className="font-mono text-[10px] text-[#8d8c86]">
                        {new Date(f.created_at).toLocaleString()}
                      </span>
                    </div>
                    {f.note && (
                      <p className="mt-2 text-xs text-[#3d3c38]">{f.note}</p>
                    )}
                  </article>
                ))
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
