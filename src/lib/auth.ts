import { getSupabaseAdmin } from "./supabase";

export const USER_COOKIE_NAME = "fl_user_session";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
}

interface StoredTokenPair {
  at: string;
  rt: string;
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

export function encodeSessionCookie(at: string, rt: string): string {
  return Buffer.from(JSON.stringify({ at, rt }), "utf8").toString("base64url");
}

function decodeSessionCookie(raw: string | undefined): StoredTokenPair | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    ) as Partial<StoredTokenPair>;
    if (typeof parsed.at === "string" && typeof parsed.rt === "string") {
      return { at: parsed.at, rt: parsed.rt };
    }
  } catch {}
  return null;
}

export function getUserCookieOptions(maxAgeSec: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSec,
  };
}

export async function getUserFromRequest(request: Request): Promise<{
  user: AuthUser | null;
  refreshedCookie?: string;
}> {
  const sb = getSupabaseAdmin();
  if (!sb) return { user: null };

  const tokens = decodeSessionCookie(
    readCookie(request.headers.get("cookie"), USER_COOKIE_NAME),
  );
  if (!tokens) return { user: null };

  try {
    let authUserId: string | null = null;
    let authEmail = "";
    let metaUsername = "";
    let metaDisplay = "";
    let refreshedCookie: string | undefined;

    const { data: userData, error: userErr } = await sb.auth.getUser(tokens.at);
    if (!userErr && userData?.user) {
      authUserId = userData.user.id;
      authEmail = userData.user.email ?? "";
      metaUsername = String(userData.user.user_metadata?.username ?? "");
      metaDisplay = String(userData.user.user_metadata?.display_name ?? metaUsername);
    } else if (tokens.rt) {
      const { data: refData, error: refErr } = await sb.auth.refreshSession({
        refresh_token: tokens.rt,
      });
      if (!refErr && refData?.session && refData.user) {
        authUserId = refData.user.id;
        authEmail = refData.user.email ?? "";
        metaUsername = String(refData.user.user_metadata?.username ?? "");
        metaDisplay = String(refData.user.user_metadata?.display_name ?? metaUsername);
        refreshedCookie = encodeSessionCookie(
          refData.session.access_token,
          refData.session.refresh_token,
        );
      }
    }

    if (!authUserId) return { user: null };

    // Use a fresh service-role client so a prior refreshSession call cannot replace the Authorization header.
    const db = getSupabaseAdmin() ?? sb;
    const { data: profile } = await db
      .from("user_profiles")
      .select("id, username, display_name, email")
      .eq("id", authUserId)
      .maybeSingle();

    if (profile) {
      return {
        user: {
          id: profile.id as string,
          username: profile.username as string,
          displayName: (profile.display_name as string) || (profile.username as string),
          email: profile.email as string,
        },
        refreshedCookie,
      };
    }

    if (!metaUsername) return { user: null };
    return {
      user: {
        id: authUserId,
        username: metaUsername.toLowerCase(),
        displayName: metaDisplay || metaUsername,
        email: authEmail,
      },
      refreshedCookie,
    };
  } catch {
    return { user: null };
  }
}

export async function lookupEmailByIdentifier(
  identifier: string,
): Promise<string | null> {
  const clean = identifier.trim();
  if (!clean) return null;
  if (clean.includes("@")) return clean.toLowerCase();

  const sb = getSupabaseAdmin();
  if (!sb) return null;

  const { data } = await sb
    .from("user_profiles")
    .select("email")
    .eq("username", clean.toLowerCase())
    .maybeSingle();

  return (data?.email as string | undefined) ?? null;
}
