import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_COACH_THRESHOLDS,
  mergeCoachThresholds,
  type CoachThresholds,
} from "./coach-thresholds";

export interface ErrorLogEntry {
  id: string;
  created_at: string;
  source: "client" | "server" | "camera" | "pose";
  severity: "error" | "warning" | "info";
  error_code: string | null;
  message: string;
  context: Record<string, unknown>;
  user_id?: string | null;
  username?: string | null;
  device_id?: string | null;
}

export interface HyroxSessionRow {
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
  efficiency_tips: string[];
  top_issues: Array<{ faultCode: string; count: number; fix: string }>;
  device_type: string | null;
  user_id?: string | null;
  username?: string | null;
  device_id?: string | null;
  rep_pace_rpm?: number | null;
  tracked_frames?: number | null;
}

export interface HyroxFeedbackRow {
  id: string;
  created_at: string;
  session_ref: string | null;
  station_id: string;
  station_name: string;
  rating: "good" | "bad";
  reason_tags: string[];
  note: string | null;
  user_id?: string | null;
  username?: string | null;
  device_id?: string | null;
}

export interface AnalyticsEventRow {
  id: string;
  created_at: string;
  event_name: string;
  session_id: string | null;
  page_path: string;
  station_id: string | null;
  device_type: string | null;
  properties: Record<string, unknown>;
  user_id?: string | null;
  username?: string | null;
  device_id?: string | null;
}

export interface UserProfileRow {
  id: string;
  username: string;
  display_name: string;
  email: string;
  created_at: string;
}

export interface CoachConfigRow {
  id: string;
  version: number;
  created_at: string;
  created_by: string;
  change_summary: string;
  thresholds: CoachThresholds;
  is_active: boolean;
}

const g = globalThis as typeof globalThis & {
  __flMemErrors?: ErrorLogEntry[];
  __flMemSessions?: HyroxSessionRow[];
  __flMemFeedback?: HyroxFeedbackRow[];
  __flMemEvents?: AnalyticsEventRow[];
  __flMemConfigCache?: { ts: number; thresholds: CoachThresholds; version: number };
};

const memErrors = (g.__flMemErrors ??= []);
const memSessions = (g.__flMemSessions ??= []);
const memFeedback = (g.__flMemFeedback ??= []);
const memEvents = (g.__flMemEvents ??= []);

function normalizeUrl(raw: string): string {
  return raw.trim().replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
}

export function isSupabaseConfigured(): boolean {
  const url = normalizeUrl(process.env.SUPABASE_URL ?? "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return Boolean(url && key && url.startsWith("https://") && key.length >= 20);
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  return createClient(
    normalizeUrl(process.env.SUPABASE_URL!),
    process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

export async function logErrorEvent(input: {
  source: ErrorLogEntry["source"];
  severity?: ErrorLogEntry["severity"];
  errorCode?: string | null;
  message: string;
  context?: Record<string, unknown>;
  userId?: string | null;
  username?: string | null;
  deviceId?: string | null;
}) {
  const entry: ErrorLogEntry = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    source: input.source,
    severity: input.severity ?? "error",
    error_code: input.errorCode ?? null,
    message: String(input.message || "Unknown error").slice(0, 1500),
    context: input.context ?? {},
    user_id: input.userId ?? null,
    username: input.username ?? null,
    device_id: input.deviceId ?? null,
  };

  console.error(`[FaultLine:${entry.source}]`, entry.error_code ?? "", entry.message);

  const sb = getSupabaseAdmin();
  if (sb) {
    try {
      const { error } = await sb.from("error_logs").insert({
        source: entry.source,
        severity: entry.severity,
        error_code: entry.error_code,
        message: entry.message,
        context: entry.context,
        user_id: entry.user_id,
        username: entry.username,
        device_id: entry.device_id,
      });
      if (!error) return { storage: "supabase" as const };
    } catch {}
  }

  memErrors.unshift(entry);
  if (memErrors.length > 100) memErrors.length = 100;
  return { storage: "memory" as const };
}

export async function saveAnalyticsEvent(input: {
  eventName: string;
  sessionId?: string | null;
  pagePath?: string;
  stationId?: string | null;
  deviceType?: string | null;
  properties?: Record<string, unknown>;
  userId?: string | null;
  username?: string | null;
  deviceId?: string | null;
}) {
  const entry: AnalyticsEventRow = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    event_name: String(input.eventName || "unknown").slice(0, 80),
    session_id: input.sessionId ? String(input.sessionId).slice(0, 80) : null,
    page_path: String(input.pagePath || "/").slice(0, 120),
    station_id: input.stationId ? String(input.stationId).slice(0, 60) : null,
    device_type: input.deviceType ? String(input.deviceType).slice(0, 40) : null,
    properties: input.properties ?? {},
    user_id: input.userId ?? null,
    username: input.username ?? null,
    device_id: input.deviceId ? String(input.deviceId).slice(0, 80) : null,
  };

  const sb = getSupabaseAdmin();
  if (sb) {
    try {
      const { error } = await sb.from("analytics_events").insert({
        event_name: entry.event_name,
        session_id: entry.session_id,
        page_path: entry.page_path,
        station_id: entry.station_id,
        device_type: entry.device_type,
        properties: entry.properties,
        user_id: entry.user_id,
        username: entry.username,
        device_id: entry.device_id,
      });
      if (!error) return { storage: "supabase" as const };
    } catch {}
  }

  memEvents.unshift(entry);
  if (memEvents.length > 300) memEvents.length = 300;
  return { storage: "memory" as const };
}

export async function saveHyroxSession(input: {
  stationId: string;
  stationName: string;
  source: string;
  durationSec: number;
  totalReps: number;
  cleanReps: number;
  riskReps: number;
  estimatedPenaltySec: number;
  efficiencyTips?: string[];
  topIssues?: Array<{ faultCode: string; count: number; fix: string }>;
  deviceType?: string | null;
  userId?: string | null;
  username?: string | null;
  deviceId?: string | null;
  repPaceRpm?: number | null;
  trackedFrames?: number | null;
}) {
  const durationSec = Math.max(0, Math.round(input.durationSec));
  const totalReps = Math.max(0, Math.round(input.totalReps));
  const computedPace =
    typeof input.repPaceRpm === "number" && Number.isFinite(input.repPaceRpm)
      ? Number(input.repPaceRpm.toFixed(1))
      : totalReps >= 2 && durationSec >= 3
        ? Number(((totalReps / durationSec) * 60).toFixed(1))
        : null;

  const entry: HyroxSessionRow = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    station_id: input.stationId,
    station_name: input.stationName,
    source: input.source,
    duration_sec: durationSec,
    total_reps: totalReps,
    clean_reps: Math.max(0, Math.round(input.cleanReps)),
    risk_reps: Math.max(0, Math.round(input.riskReps)),
    estimated_penalty_sec: Math.max(0, Math.round(input.estimatedPenaltySec)),
    efficiency_tips: input.efficiencyTips ?? [],
    top_issues: input.topIssues ?? [],
    device_type: input.deviceType ?? null,
    user_id: input.userId ?? null,
    username: input.username ?? null,
    device_id: input.deviceId ? String(input.deviceId).slice(0, 80) : null,
    rep_pace_rpm: computedPace,
    tracked_frames:
      typeof input.trackedFrames === "number" ? Math.round(input.trackedFrames) : null,
  };

  const sb = getSupabaseAdmin();
  if (sb) {
    try {
      const { data, error } = await sb
        .from("hyrox_sessions")
        .insert({
          station_id: entry.station_id,
          station_name: entry.station_name,
          source: entry.source,
          duration_sec: entry.duration_sec,
          total_reps: entry.total_reps,
          clean_reps: entry.clean_reps,
          risk_reps: entry.risk_reps,
          estimated_penalty_sec: entry.estimated_penalty_sec,
          efficiency_tips: entry.efficiency_tips,
          top_issues: entry.top_issues,
          device_type: entry.device_type,
          user_id: entry.user_id,
          username: entry.username,
          device_id: entry.device_id,
          rep_pace_rpm: entry.rep_pace_rpm,
          tracked_frames: entry.tracked_frames,
        })
        .select("id")
        .single();
      if (!error && data) {
        return { storage: "supabase" as const, id: data.id as string };
      }
    } catch {}
  }

  memSessions.unshift(entry);
  if (memSessions.length > 100) memSessions.length = 100;
  return { storage: "memory" as const, id: entry.id };
}

export async function saveHyroxFeedback(input: {
  sessionRef?: string | null;
  stationId: string;
  stationName: string;
  rating: "good" | "bad";
  reasonTags?: string[];
  note?: string | null;
  userId?: string | null;
  username?: string | null;
  deviceId?: string | null;
}) {
  const entry: HyroxFeedbackRow = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    session_ref: input.sessionRef ? String(input.sessionRef).slice(0, 120) : null,
    station_id: String(input.stationId).slice(0, 60),
    station_name: String(input.stationName).slice(0, 100),
    rating: input.rating,
    reason_tags: (input.reasonTags ?? []).slice(0, 8),
    note: input.note ? String(input.note).trim().slice(0, 600) : null,
    user_id: input.userId ?? null,
    username: input.username ?? null,
    device_id: input.deviceId ? String(input.deviceId).slice(0, 80) : null,
  };

  const sb = getSupabaseAdmin();
  if (sb) {
    try {
      const { error } = await sb.from("hyrox_feedback").insert({
        session_ref: entry.session_ref,
        station_id: entry.station_id,
        station_name: entry.station_name,
        rating: entry.rating,
        reason_tags: entry.reason_tags,
        note: entry.note,
        user_id: entry.user_id,
        username: entry.username,
        device_id: entry.device_id,
      });
      if (!error) return { storage: "supabase" as const, entry };
    } catch {}
  }

  memFeedback.unshift(entry);
  if (memFeedback.length > 100) memFeedback.length = 100;
  return { storage: "memory" as const, entry };
}

export async function getActiveCoachConfig(): Promise<{
  thresholds: CoachThresholds;
  version: number;
  source: "supabase" | "default";
}> {
  const cached = g.__flMemConfigCache;
  if (cached && Date.now() - cached.ts < 30_000) {
    return {
      thresholds: cached.thresholds,
      version: cached.version,
      source: cached.version > 0 ? "supabase" : "default",
    };
  }

  const sb = getSupabaseAdmin();
  if (sb) {
    try {
      const { data, error } = await sb
        .from("coach_config")
        .select("version, thresholds")
        .eq("is_active", true)
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        const thresholds = mergeCoachThresholds(data.thresholds);
        const version = Number(data.version) || 1;
        g.__flMemConfigCache = { ts: Date.now(), thresholds, version };
        return { thresholds, version, source: "supabase" };
      }
    } catch {}
  }

  g.__flMemConfigCache = { ts: Date.now(), thresholds: DEFAULT_COACH_THRESHOLDS, version: 0 };
  return { thresholds: DEFAULT_COACH_THRESHOLDS, version: 0, source: "default" };
}

export function clearCoachConfigCache() {
  delete g.__flMemConfigCache;
}

export async function fetchAdminSnapshot() {
  const sb = getSupabaseAdmin();
  let errors: ErrorLogEntry[] = memErrors;
  let sessions: HyroxSessionRow[] = memSessions;
  let feedback: HyroxFeedbackRow[] = memFeedback;
  let events: AnalyticsEventRow[] = memEvents;
  let users: UserProfileRow[] = [];
  let configs: CoachConfigRow[] = [];
  let storage: "supabase" | "memory" = "memory";

  const tablesReady = {
    error_logs: false,
    hyrox_sessions: false,
    hyrox_feedback: false,
    analytics_events: false,
    user_profiles: false,
    coach_config: false,
  };

  if (sb) {
    const [errRes, sesRes, fbRes, evtRes, usrRes, cfgRes] = await Promise.all([
      sb.from("error_logs").select("*").order("created_at", { ascending: false }).limit(120),
      sb.from("hyrox_sessions").select("*").order("created_at", { ascending: false }).limit(200),
      sb.from("hyrox_feedback").select("*").order("created_at", { ascending: false }).limit(150),
      sb.from("analytics_events").select("*").order("created_at", { ascending: false }).limit(300),
      sb.from("user_profiles").select("id, username, display_name, email, created_at").order("created_at", { ascending: false }).limit(200),
      sb.from("coach_config").select("id, version, created_at, created_by, change_summary, thresholds, is_active").order("version", { ascending: false }).limit(25),
    ]);

    storage = "supabase";
    if (!errRes.error) {
      tablesReady.error_logs = true;
      errors = (errRes.data ?? []) as ErrorLogEntry[];
    }
    if (!sesRes.error) {
      tablesReady.hyrox_sessions = true;
      sessions = (sesRes.data ?? []) as HyroxSessionRow[];
    }
    if (!fbRes.error) {
      tablesReady.hyrox_feedback = true;
      feedback = (fbRes.data ?? []) as HyroxFeedbackRow[];
    }
    if (!evtRes.error) {
      tablesReady.analytics_events = true;
      events = (evtRes.data ?? []) as AnalyticsEventRow[];
    }
    if (!usrRes.error) {
      tablesReady.user_profiles = true;
      users = (usrRes.data ?? []) as UserProfileRow[];
    }
    if (!cfgRes.error) {
      tablesReady.coach_config = true;
      configs = (cfgRes.data ?? []) as CoachConfigRow[];
    }
  }

  return { storage, tablesReady, errors, sessions, feedback, events, users, configs };
}
