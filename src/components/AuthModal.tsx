"use client";

import { useState } from "react";
import { Eye, EyeOff, X } from "lucide-react";

export interface ClientUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
}

interface AuthModalProps {
  onClose: () => void;
  onSuccess: (user: ClientUser) => void;
  initialTab?: "login" | "signup";
}

export function AuthModal({
  onClose,
  onSuccess,
  initialTab = "login",
}: AuthModalProps) {
  const [tab, setTab] = useState<"login" | "signup">(initialTab);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const endpoint = tab === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const payload =
        tab === "signup"
          ? { username: username.trim(), email: email.trim(), password }
          : { identifier: identifier.trim(), password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        user?: ClientUser;
        error?: string;
      };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Something went wrong. Please try again.");
        return;
      }
      onSuccess(data.user);
      onClose();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={tab === "signup" ? "Create account" : "Sign in"}
    >
      <div className="w-full max-w-sm rounded-xl border border-[#e6e4de] bg-white p-6">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[#141413]">
              {tab === "signup" ? "Create account" : "Sign in"}
            </h2>
            <p className="mt-0.5 text-xs text-[#686762]">
              {tab === "signup"
                ? "Instant signup — no email verification needed."
                : "Sync progress across your phone and laptop."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-[#8d8c86] hover:text-[#141413]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg border border-[#e6e4de] bg-[#f7f7f4] p-1">
          <button
            type="button"
            onClick={() => {
              setTab("login");
              setError(null);
            }}
            className={`rounded-md py-1.5 text-xs font-medium transition ${
              tab === "login"
                ? "bg-white text-[#141413] shadow-xs"
                : "text-[#686762] hover:text-[#141413]"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("signup");
              setError(null);
            }}
            className={`rounded-md py-1.5 text-xs font-medium transition ${
              tab === "signup"
                ? "bg-white text-[#141413] shadow-xs"
                : "text-[#686762] hover:text-[#141413]"
            }`}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {tab === "signup" ? (
            <>
              <div>
                <label className="mb-1 block font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#686762]">
                  Username
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={24}
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. runner_01"
                  className="w-full rounded-md border border-[#d6d3cb] bg-[#fafaf8] px-3 py-2 text-sm outline-none focus:border-[#141413]"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#686762]">
                  Email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-md border border-[#d6d3cb] bg-[#fafaf8] px-3 py-2 text-sm outline-none focus:border-[#141413]"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="mb-1 block font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#686762]">
                Username or email
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="username or you@example.com"
                className="w-full rounded-md border border-[#d6d3cb] bg-[#fafaf8] px-3 py-2 text-sm outline-none focus:border-[#141413]"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#686762]">
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={tab === "signup" ? 8 : 1}
                autoComplete={tab === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={tab === "signup" ? "At least 8 characters" : "Enter password"}
                className="w-full rounded-md border border-[#d6d3cb] bg-[#fafaf8] px-3 py-2 pr-9 text-sm outline-none focus:border-[#141413]"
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

          {error && (
            <p className="rounded-md border border-[#D20A2E]/35 bg-[#D20A2E]/[0.05] px-3 py-2 text-xs text-[#a80824]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-[#141413] px-4 py-2.5 text-xs font-medium text-white transition hover:bg-[#2a2a28] disabled:opacity-60"
          >
            {busy
              ? "Working..."
              : tab === "signup"
                ? "Create account"
                : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
