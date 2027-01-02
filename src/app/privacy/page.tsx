"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Shield, Trash2 } from "lucide-react";
import { BRAND } from "@/lib/brand";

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
      setStatus("Your account and all saved sets have been deleted.");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f2f2f7] text-black">
      <header className="sticky top-0 z-30 border-b border-[#e5e5ea] bg-[#f2f2f7]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="ios-press inline-flex items-center gap-0.5 text-[16px] font-medium text-[#ff0033]"
          >
            <ChevronLeft className="h-5 w-5" />
            {BRAND.name}
          </Link>
          <span className="text-[14px] font-semibold text-black">Privacy</span>
          <span className="w-16" aria-hidden="true" />
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 pb-16 pt-6 sm:px-6">
        <div className="px-1">
          <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-black text-white">
            <Shield className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-[32px] font-bold tracking-[-0.025em] text-black">
            Privacy &amp; Data
          </h1>
          <p className="mt-1 text-[15px] text-[#6e6e73]">
            {BRAND.name} keeps your workout videos private on your phone.
          </p>
        </div>

        <section className="ios-card divide-y divide-[#e5e5ea] overflow-hidden">
          <div className="p-5">
            <h2 className="text-[16px] font-semibold text-black">
              Videos stay on your device
            </h2>
            <p className="mt-1 text-[14px] leading-relaxed text-[#6e6e73]">
              Camera feeds and uploaded clips are analyzed inside your browser using
              on-device pose tracking. Raw videos are never uploaded or stored on our
              servers.
            </p>
          </div>

          <div className="p-5">
            <h2 className="text-[16px] font-semibold text-black">
              What gets saved
            </h2>
            <ul className="mt-1.5 space-y-1.5 text-[14px] leading-relaxed text-[#6e6e73]">
              <li>Set summaries (station, reps, penalty risk, pace, form tips)</li>
              <li>Optional account (username, email, securely hashed password)</li>
              <li>Anonymous device logs and error reports to fix phone issues</li>
            </ul>
          </div>

          <div className="p-5">
            <h2 className="text-[16px] font-semibold text-black">Guest mode</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-[#6e6e73]">
              No account required. Guest sets use a random device ID stored locally
              in your browser.
            </p>
          </div>

          <div className="p-5">
            <h2 className="text-[16px] font-semibold text-black">Cookies</h2>
            <p className="mt-1 text-[14px] leading-relaxed text-[#6e6e73]">
              Essential HttpOnly session cookies only. No ad trackers or third-party
              marketing cookies.
            </p>
          </div>
        </section>

        <section className="ios-card p-5">
          <h2 className="text-[16px] font-semibold text-black">
            Delete account &amp; data
          </h2>

          {status && (
            <p className="mt-3 rounded-[12px] bg-[#34c759]/12 px-3.5 py-2.5 text-[13px] font-medium text-[#1e8e3e]">
              {status}
            </p>
          )}
          {error && (
            <p className="mt-3 rounded-[12px] bg-[#ff0033]/12 px-3.5 py-2.5 text-[13px] font-medium text-[#d9002b]">
              {error}
            </p>
          )}

          {!user ? (
            <p className="mt-1.5 text-[14px] text-[#6e6e73]">
              Sign in from the main app to permanently delete your account and sets.
            </p>
          ) : !confirming ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[14px] text-[#6e6e73]">
                Signed in as <strong className="text-black">@{user.displayName}</strong>.
              </p>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="ios-press inline-flex h-10 items-center gap-1.5 rounded-full bg-[#ff0033]/10 px-4 text-[14px] font-semibold text-[#ff0033]"
              >
                <Trash2 className="h-4 w-4" />
                Delete account
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-3 rounded-[16px] bg-[#ff0033]/8 p-4">
              <p className="text-[14px] font-medium text-[#d9002b]">
                Permanently delete @{user.displayName} and all saved history? This
                cannot be undone.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDelete}
                  className="ios-press h-10 rounded-full bg-[#ff0033] px-5 text-[14px] font-semibold text-white disabled:opacity-50"
                >
                  {busy ? "Deleting..." : "Delete permanently"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                  className="ios-press h-10 rounded-full bg-white px-5 text-[14px] font-semibold text-black"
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
