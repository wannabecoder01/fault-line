/**
 * Optional local CLI script to pull Fault Line logs + feedback from Supabase,
 * ask Gemini (or Anthropic) for threshold suggestions, and save a reviewable JSON file.
 *
 * Usage:
 *   node --env-file=.env.local scripts/analyze-feedback.mjs
 *
 * Safe by design: it ONLY writes a proposal JSON file — it never auto-edits code.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
const geminiKey = (process.env.GEMINI_API_KEY ?? "").trim();
const geminiModel = (process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite").trim();

if (!url || !key) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in env.");
  process.exit(1);
}

const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const [sesRes, fbRes, errRes, cfgRes] = await Promise.all([
  sb.from("hyrox_sessions").select("*").order("created_at", { ascending: false }).limit(80),
  sb.from("hyrox_feedback").select("*").order("created_at", { ascending: false }).limit(80),
  sb.from("error_logs").select("error_code, message, username, device_id, created_at").order("created_at", { ascending: false }).limit(40),
  sb.from("coach_config").select("version, thresholds").eq("is_active", true).order("version", { ascending: false }).limit(1).maybeSingle(),
]);

const report = {
  exportedAt: new Date().toISOString(),
  counts: {
    sessions: sesRes.data?.length ?? 0,
    feedback: fbRes.data?.length ?? 0,
    errors: errRes.data?.length ?? 0,
  },
  activeConfigVersion: cfgRes.data?.version ?? 0,
  currentThresholds: cfgRes.data?.thresholds ?? "code-defaults",
  aiSuggestion: null,
};

if (geminiKey) {
  const prompt = `Review these Fault Line HYROX sessions and feedback. Return concise JSON: { "summary": string, "priorityStations": string[], "suggestedTweaks": [{ "station": string, "field": string, "reason": string }] }.
Feedback: ${JSON.stringify((fbRes.data ?? []).slice(0, 40))}
Sessions: ${JSON.stringify((sesRes.data ?? []).slice(0, 40).map((s) => ({ st: s.station_id, reps: s.total_reps, clean: s.clean_reps, risk: s.risk_reps, pen: s.estimated_penalty_sec, issues: s.top_issues })))}
Errors: ${JSON.stringify((errRes.data ?? []).slice(0, 20))}`;

  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
      }),
    },
  );
  if (resp.ok) {
    const json = await resp.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    try {
      report.aiSuggestion = JSON.parse(text);
    } catch {
      report.aiSuggestion = text;
    }
  } else {
    console.warn(`Gemini call returned ${resp.status}`);
  }
} else {
  console.warn("GEMINI_API_KEY not set — exporting raw snapshot only.");
}

const outPath = path.join(process.cwd(), "feedback-review-report.json");
fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");
console.log(`Saved review report to ${outPath}`);
console.log(JSON.stringify(report.counts));
console.log("Review suggestions inside /admin -> Tuning (or share this file here) before applying.");
