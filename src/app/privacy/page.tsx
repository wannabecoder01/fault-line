"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Shield, Trash2 } from "lucide-react";

interface MeUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
}

export default function PrivacyPage() {
  const [user, setUser] = useState<MeUser | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { user?: MeUser | null } | null) => {
        if (d?.user) setUser(d.user);
      })
      .catch(() => {});
  }, []);

  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const res = await fetch("/api/auth/account", { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? "Could not delete account.");
        return;
      }
      setUser(null);
      setConfirming(false);
      setStatus("Your account and all saved workout logs have been permanently deleted.");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f7f4] text-[#141413]">
      <header className="sticky top-0 z-30 border-b border-[#e6e4de] bg-[#f7f7f4]/90 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Fault Line
          </Link>
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#686762]">
            Privacy &amp; Data
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8 sm:px-6">
        <section className="rounded-xl border border-[#e6e4de] bg-white p-6">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-[#141413]" />
            <h1 className="text-xl font-semibold tracking-tight text-[#141413]">
              Privacy &amp; Your Data
            </h1>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#52514c]">
            Fault Line is built so your workout videos stay private by default. Here is
            exactly what happens with your data — in plain English.
          </p>

          <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#3d3c38]">
            <div>
              <h2 className="font-semibold text-[#141413]">
                1. Videos stay on your device
              </h2>
              <p className="mt-1">
                Live camera feeds and uploaded workout clips are analyzed directly inside
                your browser using on-device pose tracking (MediaPipe BlazePose). Your raw
                videos are <strong>never uploaded or stored</strong> on our servers.
              </p>
            </div>

            <div>
              <h2 className="font-semibold text-[#141413]">
                2. What we store when you use the app
              </h2>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>
                  <strong>Set summaries:</strong> Station name, rep counts, penalty risk,
                  duration, and top form tips (so Progress and the Leaderboard work).
                </li>
                <li>
                  <strong>Optional account info:</strong> If you create an account, we store
                  your username, email, and a securely hashed password (via Supabase Auth).
                  Your email is never shown on the public leaderboard.
                </li>
                <li>
                  <strong>Device &amp; reliability logs:</strong> Basic browser/OS type,
                  screen size, anonymous device ID, feedback notes, and error reports so we
                  can fix bugs across phones.
                </li>
              </ul>
            </div>

            <div>
              <h2 className="font-semibold text-[#141413]">3. Guest mode</h2>
              <p className="mt-1">
                You don&apos;t need an account to check your form. Guest sets are only linked
                to a random device ID stored in your browser&apos;s localStorage.
              </p>
            </div>

            <div>
              <h2 className="font-semibold text-[#141413]">4. Cookies</h2>
              <p className="mt-1">
                We only use essential <code className="rounded bg-[#f1f0ec] px-1 font-mono text-xs">HttpOnly</code>{" "}
                session cookies to keep you signed in. No ad trackers or third-party marketing
                cookies.
              </p>
            </div>
          </div>
        </section>

        {/* Self-serve Account Deletion */}
        <section className="rounded-xl border border-[#e6e4de] bg-white p-6">
          <h2 className="text-sm font-semibold text-[#141413]">
            Delete your account &amp; data
          </h2>

          {status && (
            <p className="mt-3 rounded-lg border border-[#e6e4de] bg-[#fafaf8] px-3 py-2 text-xs text-[#141413]">
              {status}
            </p>
          )}
          {error && (
            <p className="mt-3 rounded-lg border border-[#D20A2E]/35 bg-[#D20A2E]/[0.05] px-3 py-2 text-xs text-[#a80824]">
              {error}
            </p>
          )}

          {!user ? (
            <p className="mt-2 text-xs text-[#686762]">
              Sign in from the main app to delete an existing account and all its saved
              sets, feedback, and logs permanently.
            </p>
          ) : !confirming ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#52514c]">
                Signed in as <strong className="text-[#141413]">@{user.displayName}</strong>{" "}
                ({user.email}). Deleting removes your profile, sets, leaderboard entry, and
                feedback permanently.
              </p>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#D20A2E]/40 bg-white px-3 text-xs font-medium text-[#D20A2E] transition hover:bg-[#D20A2E] hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete account
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-3 rounded-lg border border-[#D20A2E]/35 bg-[#D20A2E]/[0.05] p-4">
              <p className="text-xs font-medium text-[#a80824]">
                Are you sure? This permanently deletes @{user.displayName} and cannot be
                undone.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="rounded-md bg-[#D20A2E] px-4 py-1.5 text-xs font-medium text-white transition hover:bg-[#a80824] disabled:opacity-60"
                >
                  {busy ? "Deleting..." : "Yes, permanently delete"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                  className="rounded-md border border-[#d6d3cb] bg-white px-4 py-1.5 text-xs font-medium text-[#52514c] hover:text-[#141413]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
