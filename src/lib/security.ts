import { NextResponse } from "next/server";

interface Bucket {
  timestamps: number[];
}

const g = globalThis as typeof globalThis & {
  __flRateLimitBuckets?: Map<string, Bucket>;
  __flRateLimitLastPrune?: number;
};

const buckets = (g.__flRateLimitBuckets ??= new Map<string, Bucket>());

function pruneOldBuckets(now: number, maxWindowMs: number) {
  const last = g.__flRateLimitLastPrune ?? 0;
  if (now - last < 60_000) return;
  g.__flRateLimitLastPrune = now;
  const cutoff = now - maxWindowMs;
  for (const [key, bucket] of buckets.entries()) {
    const fresh = bucket.timestamps.filter((t) => t > cutoff);
    if (fresh.length === 0) buckets.delete(key);
    else bucket.timestamps = fresh;
  }
}

export function getClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "local";
}

/**
 * In-memory sliding-window rate limiter per serverless instance.
 * Slows brute-force, credential stuffing, and spam floods with zero extra cost.
 * For distributed global rate limiting at scale, pair with Upstash Redis or Vercel WAF.
 */
export function checkRateLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const now = Date.now();
  pruneOldBuckets(now, Math.max(windowMs, 15 * 60_000));

  const key = `${scope}:${identifier}`;
  const cutoff = now - windowMs;
  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, limit - bucket.timestamps.length),
  };
}

export function clearRateLimit(scope: string, identifier: string) {
  buckets.delete(`${scope}:${identifier}`);
}

export function rateLimitResponse(retryAfterSec: number, message?: string) {
  return NextResponse.json(
    {
      error:
        message ??
        `Too many requests. Please wait ${retryAfterSec}s and try again.`,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSec),
        "Cache-Control": "no-store",
      },
    },
  );
}

/**
 * CSRF protection for cookie-authenticated mutations.
 * Blocks cross-site browser requests whose Origin/Referer host does not match
 * the app host, while allowing non-browser CLI/server tests without Origin.
 */
export function isSameOriginRequest(request: Request): boolean {
  const host = (
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    ""
  )
    .split(",")[0]
    ?.trim()
    .toLowerCase();

  if (!host) return true;

  const origin = request.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }

  return true;
}

export function csrfBlockResponse() {
  return NextResponse.json(
    { error: "Cross-site request blocked." },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}

export function jsonByteSize(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value ?? {})).length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "root",
  "system",
  "support",
  "help",
  "owner",
  "staff",
  "mod",
  "moderator",
  "faultline",
  "fault-line",
  "fault_line",
  "hyrox",
  "api",
  "guest",
  "null",
  "undefined",
]);
