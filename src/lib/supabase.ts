import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface ErrorLogEntry {
  id: string;
  created_at: string;
  source: "client" | "server" | "camera" | "pose";
  severity: "error" | "warning" | "info";
  error_code: string | null;
  message: string;
  context: Record<string, unknown>;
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
}

const g = globalThis as typeof globalThis & {
  __flMemErrors?: ErrorLogEntry[];
  __flMemSessions?: HyroxSessionRow[];
  __flMemFeedback?: HyroxFeedbackRow[];
  __flMemEvents?: AnalyticsEventRow[];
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
}) {
  const entry: ErrorLogEntry = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    source: input.source,
    severity: input.severity ?? "error",
    error_code: input.errorCode ?? null,
    message: String(input.message || "Unknown error").slice(0, 1500),
    context: input.context ?? {},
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
}) {
  const entry: HyroxSessionRow = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    station_id: input.stationId,
    station_name: input.stationName,
    source: input.source,
    duration_sec: Math.max(0, Math.round(input.durationSec)),
    total_reps: Math.max(0, Math.round(input.totalReps)),
    clean_reps: Math.max(0, Math.round(input.cleanReps)),
    risk_reps: Math.max(0, Math.round(input.riskReps)),
    estimated_penalty_sec: Math.max(0, Math.round(input.estimatedPenaltySec)),
    efficiency_tips: input.efficiencyTips ?? [],
    top_issues: input.topIssues ?? [],
    device_type: input.deviceType ?? null,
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
      });
      if (!error) return { storage: "supabase" as const, entry };
    } catch {}
  }

  memFeedback.unshift(entry);
  if (memFeedback.length > 100) memFeedback.length = 100;
  return { storage: "memory" as const, entry };
}

export async function fetchAdminSnapshot() {
  const sb = getSupabaseAdmin();
  let errors: ErrorLogEntry[] = memErrors;
  let sessions: HyroxSessionRow[] = memSessions;
  let feedback: HyroxFeedbackRow[] = memFeedback;
  let events: AnalyticsEventRow[] = memEvents;
  let storage: "supabase" | "memory" = "memory";

  const tablesReady = {
    error_logs: false,
    hyrox_sessions: false,
    hyrox_feedback: false,
    analytics_events: false,
  };

  if (sb) {
    const [errRes, sesRes, fbRes, evtRes] = await Promise.all([
      sb.from("error_logs").select("*").order("created_at", { ascending: false }).limit(80),
      sb.from("hyrox_sessions").select("*").order("created_at", { ascending: false }).limit(80),
      sb.from("hyrox_feedback").select("*").order("created_at", { ascending: false }).limit(80),
      sb.from("analytics_events").select("*").order("created_at", { ascending: false }).limit(200),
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
  }

  return { storage, tablesReady, errors, sessions, feedback, events };
}
