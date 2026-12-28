import crypto from "node:crypto";

export const ADMIN_COOKIE_NAME = "fl_admin_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function getAdminKey(): string {
  return (process.env.ADMIN_DASHBOARD_KEY ?? "").trim();
}

export function isAdminConfigured(): boolean {
  return getAdminKey().length >= 4;
}

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

function safeEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

function sign(payload: string, key: string): string {
  return crypto
    .createHmac("sha256", `fl-admin-v1:${key}`)
    .update(payload, "utf8")
    .digest("base64url");
}

export function verifyAdminPassword(candidate: string): boolean {
  const key = getAdminKey();
  if (key.length < 4 || !candidate) return false;
  return safeEqual(candidate, key);
}

export function createSessionToken(): string {
  const key = getAdminKey();
  if (key.length < 4) {
    throw new Error("ADMIN_DASHBOARD_KEY is not configured.");
  }
  const exp = String(Date.now() + SESSION_TTL_MS);
  const sig = sign(exp, key);
  return `${exp}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const key = getAdminKey();
  if (key.length < 4) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expStr, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Date.now()) return false;

  const expected = sign(expStr, key);
  return safeEqual(sig, expected);
}

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

export function isAdminRequestAuthenticated(request: Request): boolean {
  const token = readCookie(request.headers.get("cookie"), ADMIN_COOKIE_NAME);
  return verifySessionToken(token);
}

export function getAdminCookieOptions(maxAgeSec: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSec,
  };
}
