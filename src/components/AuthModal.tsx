"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, EyeOff, X } from "lucide-react";
import { BRAND } from "@/lib/brand";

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

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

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

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="animate-backdrop-in fixed inset-0 z-[90] flex items-end justify-center bg-black/45 p-0 backdrop-blur-md sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={tab === "signup" ? "Create account" : "Sign in"}
      onClick={onClose}
    >
      <div
        className="animate-sheet-in w-full max-w-[390px] rounded-t-[28px] bg-white px-6 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-[28px] sm:pb-6 sm:pt-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#d1d1d6] sm:hidden" />

        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-[22px] font-bold tracking-[-0.02em] text-black">
              {tab === "signup" ? `Join ${BRAND.name}` : "Sign in"}
            </h2>
            <p className="mt-0.5 text-[14px] text-[#6e6e73]">
              {tab === "signup"
                ? "Takes 10 seconds. No email check."
                : "Sync progress across your devices."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="ios-press flex h-8 w-8 items-center justify-center rounded-full bg-[#f2f2f7] text-[#6e6e73] hover:text-black"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sliding iOS segmented control */}
        <div className="relative mt-5 grid grid-cols-2 rounded-full bg-[#f2f2f7] p-1">
          <div
            aria-hidden="true"
            className={`absolute bottom-1 top-1 w-[calc(50%-4px)] rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.08)] transition-transform duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] ${
              tab === "signup" ? "translate-x-[calc(100%+4px)]" : "translate-x-1"
            }`}
          />
          <button
            type="button"
            onClick={() => {
              setTab("login");
              setError(null);
            }}
            className={`relative z-10 rounded-full py-2 text-[14px] font-semibold transition-colors ${
              tab === "login" ? "text-black" : "text-[#6e6e73]"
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
            className={`relative z-10 rounded-full py-2 text-[14px] font-semibold transition-colors ${
              tab === "signup" ? "text-black" : "text-[#6e6e73]"
            }`}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {tab === "signup" ? (
            <>
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-[#6e6e73]">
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
                  placeholder="runner_01"
                  className="w-full rounded-[14px] bg-[#f2f2f7] px-4 py-3 text-[16px] text-black outline-none ring-2 ring-transparent transition placeholder:text-[#aeaeb2] focus:bg-[#ebebf0] focus:ring-black/15"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-[#6e6e73]">
                  Email
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-[14px] bg-[#f2f2f7] px-4 py-3 text-[16px] text-black outline-none ring-2 ring-transparent transition placeholder:text-[#aeaeb2] focus:bg-[#ebebf0] focus:ring-black/15"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[#6e6e73]">
                Username or email
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-[14px] bg-[#f2f2f7] px-4 py-3 text-[16px] text-black outline-none ring-2 ring-transparent transition placeholder:text-[#aeaeb2] focus:bg-[#ebebf0] focus:ring-black/15"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-[13px] font-medium text-[#6e6e73]">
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
                className="w-full rounded-[14px] bg-[#f2f2f7] px-4 py-3 pr-11 text-[16px] text-black outline-none ring-2 ring-transparent transition placeholder:text-[#aeaeb2] focus:bg-[#ebebf0] focus:ring-black/15"
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8e8e93] hover:text-black"
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" />
                ) : (
                  <Eye className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <p className="rounded-[12px] bg-[#ff0033]/10 px-3.5 py-2.5 text-[13px] font-medium text-[#d9002b]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="ios-press mt-2 h-12 w-full rounded-full bg-black text-[15px] font-semibold text-white disabled:opacity-50"
          >
            {busy
              ? "Please wait..."
              : tab === "signup"
                ? "Create Account"
                : "Sign In"}
          </button>
        </form>
      </div>
    </div>,
    document.body,
  );
}
