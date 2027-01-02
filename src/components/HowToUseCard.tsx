"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  Activity,
  Check,
  CheckCircle2,
  ChevronLeft,
  Download,
  Eye,
  EyeOff,
  Flame,
  ListChecks,
  Lock,
  Maximize2,
  PlusSquare,
  Share,
  Smartphone,
  Sun,
  Target,
  Timer,
  Trophy,
  Upload,
  Users,
  Video,
  X,
} from "lucide-react";
import { trackEvent } from "@/lib/analytics";
import { BRAND } from "@/lib/brand";
import type { ClientUser } from "./AuthModal";
import { FaultFitLogo } from "./FaultLineLogo";

export type SetupGoal = "time" | "form" | "overall";
export type SetupMode = "onboarding" | "guide";

const SETUP_DONE_KEY = "faultline_setup_v2";
const SETUP_GOAL_KEY = "faultline_goal_v1";

const TOTAL_STEPS = 6;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface HowToUseCardProps {
  modelStatus: "unloaded" | "loading" | "ready" | "error";
  user: ClientUser | null;
  open: boolean;
  mode: SetupMode;
  onClose: () => void;
  onAutoOpen: () => void;
  onAuthSuccess: (user: ClientUser) => void;
}

const GOAL_OPTIONS: Array<{
  id: SetupGoal;
  title: string;
  desc: string;
  icon: typeof Timer;
}> = [
  {
    id: "time",
    title: "Improve time",
    desc: "Cut wasted seconds and chase a sub-1:00 or sub-1:30 finish.",
    icon: Timer,
  },
  {
    id: "form",
    title: "Form corrections",
    desc: "Catch depth, lockout, and posture mistakes before race day.",
    icon: Target,
  },
  {
    id: "overall",
    title: "Overall training",
    desc: "Stay consistent across all 8 stations and build weekly streaks.",
    icon: Flame,
  },
];

function CameraSetupDiagram() {
  return (
    <div className="ios-card overflow-hidden px-5 py-4">
      <svg
        viewBox="0 0 320 160"
        className="mx-auto h-auto w-full max-w-[300px]"
        role="img"
        aria-label="Phone positioned 2 to 3 meters away at hip height showing full body inside the frame"
      >
        {/* Subtle floor line */}
        <line
          x1="16"
          y1="124"
          x2="304"
          y2="124"
          stroke="#e5e5ea"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Viewfinder cone from phone to athlete frame */}
        <polygon
          points="56,82 164,18 164,122"
          fill="#ff0033"
          fillOpacity="0.06"
        />
        <line
          x1="56"
          y1="82"
          x2="164"
          y2="20"
          stroke="#ff0033"
          strokeWidth="1.2"
          strokeDasharray="4 4"
          strokeOpacity="0.45"
        />
        <line
          x1="56"
          y1="82"
          x2="164"
          y2="122"
          stroke="#ff0033"
          strokeWidth="1.2"
          strokeDasharray="4 4"
          strokeOpacity="0.45"
        />

        {/* Phone icon at hip height */}
        <g transform="translate(34, 62)">
          <rect
            x="0"
            y="0"
            width="22"
            height="38"
            rx="5"
            fill="#1c1c1e"
          />
          <rect x="3" y="5" width="16" height="28" rx="2.5" fill="#f2f2f7" />
          <circle cx="11" cy="19" r="3" fill="#ff0033" />
          {/* Simple stand */}
          <line x1="11" y1="38" x2="11" y2="62" stroke="#8e8e93" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="3" y1="62" x2="19" y2="62" stroke="#8e8e93" strokeWidth="2.2" strokeLinecap="round" />
        </g>

        {/* Distance indicator with clean tick marks & pill label */}
        <line
          x1="45"
          y1="145"
          x2="164"
          y2="145"
          stroke="#c7c7cc"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <line x1="45" y1="140" x2="45" y2="150" stroke="#c7c7cc" strokeWidth="1.4" strokeLinecap="round" />
        <line x1="164" y1="140" x2="164" y2="150" stroke="#c7c7cc" strokeWidth="1.4" strokeLinecap="round" />
        <rect x="64" y="135" width="82" height="19" rx="9.5" fill="#ffffff" />
        <text
          x="105"
          y="148"
          textAnchor="middle"
          fontSize="10"
          fontWeight="600"
          fill="#6e6e73"
        >
          2–3 m · hip height
        </text>

        {/* Full-body framing brackets */}
        <path
          d="M178,14 H164 V28 M234,14 H248 V28 M178,124 H164 V110 M234,124 H248 V110"
          fill="none"
          stroke="#ff0033"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Minimalist athlete silhouette */}
        <circle cx="206" cy="36" r="10" fill="#000000" />
        <line x1="206" y1="48" x2="206" y2="82" stroke="#000000" strokeWidth="7" strokeLinecap="round" />
        <line x1="206" y1="56" x2="186" y2="30" stroke="#000000" strokeWidth="5.5" strokeLinecap="round" />
        <line x1="206" y1="56" x2="226" y2="30" stroke="#000000" strokeWidth="5.5" strokeLinecap="round" />
        <line x1="204" y1="82" x2="191" y2="119" stroke="#000000" strokeWidth="6" strokeLinecap="round" />
        <line x1="208" y1="82" x2="221" y2="119" stroke="#000000" strokeWidth="6" strokeLinecap="round" />

        {/* Subtle 45 deg badge */}
        <rect x="256" y="61" width="56" height="24" rx="12" fill="#f2f2f7" />
        <text
          x="284"
          y="76.5"
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="700"
          fill="#000000"
        >
          45° side
        </text>
      </svg>
    </div>
  );
}

/**
 * Full-screen, one-page-at-a-time Apple Fitness-inspired setup flow
 * using FaultFit's light #F2F2F7 / #FFFFFF / #000000 / #FF0033 palette.
 *
 * 1. Welcome to FaultFit
 * 2. Privacy (local processing, no secrets exposed)
 * 3. Set Up Account (Log in / Sign up inline, or guest)
 * 4. Goal Set (Improve time / Form corrections / Overall training)
 * 5. How to Set Up (camera framing + optional Home Screen install)
 * 6. How to Use (select workout, live camera, upload video)
 */
export function HowToUseCard({
  modelStatus,
  user,
  open,
  mode,
  onClose,
  onAutoOpen,
  onAuthSuccess,
}: HowToUseCardProps) {
  const [checkedStorage, setCheckedStorage] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [phase, setPhase] = useState<"steps" | "loading">("steps");
  const [progress, setProgress] = useState(14);
  const [showFallbackSkip, setShowFallbackSkip] = useState(false);

  // Goal state
  const [goal, setGoal] = useState<SetupGoal>("form");

  // Inline auth state (Step 3)
  const [authTab, setAuthTab] = useState<"signup" | "login">("signup");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Optional Add to Home Screen helper inside Camera Setup
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [installedNow, setInstalledNow] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const setupCompletedTrackedRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedGoal = localStorage.getItem(SETUP_GOAL_KEY);
      if (savedGoal === "time" || savedGoal === "form" || savedGoal === "overall") {
        setGoal(savedGoal);
      }
    } catch {}

    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(Boolean(standalone));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalledNow(true);
      setIsStandalone(true);
      setDeferredPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Immediately mount setup behind the splash screen for first-time visitors (zero flash of main app).
  useEffect(() => {
    if (checkedStorage) return;
    setCheckedStorage(true);
    try {
      if (localStorage.getItem(SETUP_DONE_KEY)) return;
    } catch {
      return;
    }
    trackEvent("setup_started");
    onAutoOpen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (open) {
      setDirection("forward");
      setStepIdx(mode === "guide" ? 4 : 0);
      setPhase("steps");
      setShowFallbackSkip(false);
      setShowIosGuide(false);
      setAuthError(null);
    }
  }, [open, mode]);

  const goNext = useCallback(() => {
    setDirection("forward");
    setAuthError(null);
    setStepIdx((i) => Math.min(TOTAL_STEPS - 1, i + 1));
  }, []);

  const goBack = useCallback(() => {
    setDirection("back");
    setAuthError(null);
    setStepIdx((i) => Math.max(0, i - 1));
  }, []);

  const finishAndClose = useCallback(() => {
    try {
      const wasDone = Boolean(localStorage.getItem(SETUP_DONE_KEY));
      localStorage.setItem(SETUP_DONE_KEY, "1");
      localStorage.setItem(SETUP_GOAL_KEY, goal);
      if (mode === "onboarding" && !wasDone && !setupCompletedTrackedRef.current) {
        setupCompletedTrackedRef.current = true;
        trackEvent("setup_completed", {
          properties: { goal, signedIn: Boolean(user) },
        });
      }
    } catch {}
    setPhase("steps");
    onClose();
  }, [goal, mode, user, onClose]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase === "loading") return;
      if (e.key === "Escape" && mode === "guide") finishAndClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, phase, mode, finishAndClose]);

  // Goal-gradient progress handoff while tracker finishes warming up on device.
  useEffect(() => {
    if (!open || phase !== "loading") return;

    if (modelStatus === "ready") {
      setProgress((prev) => (prev < 34 ? 34 : prev));
      const t1 = window.setTimeout(
        () => setProgress((prev) => (prev < 78 ? 78 : prev)),
        170,
      );
      const t2 = window.setTimeout(() => setProgress(100), 420);
      const t3 = window.setTimeout(finishAndClose, 760);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        window.clearTimeout(t3);
      };
    }

    if (modelStatus === "error") {
      setProgress(100);
      const t = window.setTimeout(finishAndClose, 450);
      return () => window.clearTimeout(t);
    }

    setProgress(18);
    const startMs = Date.now();
    const interval = window.setInterval(() => {
      const elapsed = (Date.now() - startMs) / 1000;
      setProgress((prev) => {
        if (prev >= 92) return 92;
        if (prev < 48) return Math.min(92, prev + 8);
        if (prev < 76) return Math.min(92, prev + 4);
        return Math.min(92, prev + (elapsed < 6 ? 1.8 : 0.6));
      });
    }, 180);

    const escapeTimer = window.setTimeout(() => {
      setShowFallbackSkip(true);
    }, 8500);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(escapeTimer);
    };
  }, [open, phase, modelStatus, finishAndClose]);

  const handleFinish = () => {
    try {
      const wasDone = Boolean(localStorage.getItem(SETUP_DONE_KEY));
      localStorage.setItem(SETUP_DONE_KEY, "1");
      localStorage.setItem(SETUP_GOAL_KEY, goal);
      if (mode === "onboarding" && !wasDone && !setupCompletedTrackedRef.current) {
        setupCompletedTrackedRef.current = true;
        trackEvent("setup_completed", {
          properties: { goal, signedIn: Boolean(user) },
        });
      }
    } catch {}
    if (mode === "guide" && modelStatus === "ready") {
      onClose();
      return;
    }
    if (modelStatus === "ready") {
      finishAndClose();
      return;
    }
    setPhase("loading");
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const endpoint = authTab === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const payload =
        authTab === "signup"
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
        setAuthError(data.error ?? "Something went wrong. Please try again.");
        return;
      }
      onAuthSuccess(data.user);
      goNext();
    } catch {
      setAuthError("Network error. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSelectGoal = (nextGoal: SetupGoal) => {
    setGoal(nextGoal);
    try {
      localStorage.setItem(SETUP_GOAL_KEY, nextGoal);
    } catch {}
  };

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => null);
      if (choice?.outcome === "accepted") {
        setInstalledNow(true);
        setIsStandalone(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowIosGuide((v) => !v);
  };

  // Optional gentle swipe navigation (disabled on Account form so typing isn't disturbed)
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (stepIdx === 2 || e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };
  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (
      stepIdx === 2 ||
      touchStartXRef.current === null ||
      touchStartYRef.current === null
    ) {
      return;
    }
    const touch = e.changedTouches[0];
    const dx = touch.clientX - touchStartXRef.current;
    const dy = touch.clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0 && stepIdx < TOTAL_STEPS - 1) goNext();
    if (dx > 0 && stepIdx > 0) goBack();
  };

  if (!open || typeof document === "undefined") return null;

  // Loading handoff screen if the on-device tracker is still warming up
  if (phase === "loading") {
    const statusText =
      modelStatus === "ready" || progress >= 100
        ? "Ready"
        : progress < 45
          ? "Starting tracker..."
          : progress < 76
            ? "Preparing on your device..."
            : "Almost ready...";

    return createPortal(
      <div
        role="status"
        aria-live="polite"
        className="fixed inset-0 z-[95] flex flex-col items-center justify-center bg-white px-6"
      >
        <div className="flex w-full max-w-[290px] flex-col items-center text-center">
          <FaultFitLogo
            size={76}
            variant="dark"
            className="shadow-[0_12px_32px_rgba(0,0,0,0.16)]"
          />

          <h2 className="font-rounded mt-5 text-[30px] font-bold tracking-[-0.03em] text-black">
            {BRAND.name}
          </h2>

          <div className="mt-8 w-full">
            <div className="mb-2 flex items-center justify-between text-[13px]">
              <span className="font-medium text-[#6e6e73]">{statusText}</span>
              <span className="font-rounded font-bold tabular-nums text-black">
                {Math.round(progress)}%
              </span>
            </div>
            <div className="h-[5px] w-full overflow-hidden rounded-full bg-[#e5e5ea]">
              <div
                className="h-full rounded-full bg-[#ff0033] transition-all duration-300 ease-out"
                style={{ width: `${Math.min(100, Math.max(8, progress))}%` }}
              />
            </div>
          </div>

          <p className="mt-3 text-[12px] text-[#8e8e93]">
            First visit only. Cached after this.
          </p>

          {showFallbackSkip && (
            <button
              type="button"
              onClick={finishAndClose}
              className="mt-6 text-[13px] font-medium text-[#ff0033] hover:opacity-80"
            >
              Continue anyway
            </button>
          )}
        </div>
      </div>,
      document.body,
    );
  }

  const animClass = direction === "forward" ? "setup-step-forward" : "setup-step-back";

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${BRAND.name} setup`}
      className="fixed inset-0 z-[85] flex flex-col bg-[#f2f2f7] text-black"
      style={{
        paddingTop: "max(0.75rem, env(safe-area-inset-top))",
        paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))",
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Minimal Apple-style top bar */}
      <div className="mx-auto flex h-12 w-full max-w-[460px] shrink-0 items-center justify-between px-4 sm:px-6">
        <div className="flex w-10 items-center justify-start">
          {stepIdx > 0 && (
            <button
              type="button"
              onClick={goBack}
              aria-label="Back"
              className="ios-press flex h-9 w-9 items-center justify-center rounded-full bg-white/85 text-black shadow-[0_1px_4px_rgba(0,0,0,0.06)]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Ultra-slim segmented progress bar */}
        <div className="flex w-36 items-center gap-1.5" aria-hidden="true">
          {Array.from({ length: TOTAL_STEPS }).map((_, idx) => (
            <span
              key={idx}
              className={`h-[3px] flex-1 rounded-full transition-colors duration-300 ${
                idx <= stepIdx ? "bg-[#ff0033]" : "bg-[#d1d1d6]"
              }`}
            />
          ))}
        </div>

        <div className="flex w-10 items-center justify-end">
          {mode === "guide" && (
            <button
              type="button"
              onClick={finishAndClose}
              aria-label="Close"
              className="ios-press flex h-9 w-9 items-center justify-center rounded-full bg-white/85 text-[#6e6e73] shadow-[0_1px_4px_rgba(0,0,0,0.06)] hover:text-black"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Main single-page content */}
      <div className="flex flex-1 flex-col overflow-y-auto px-6 py-4">
        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center">
          {/* STEP 1: Welcome to FaultFit */}
          {stepIdx === 0 && (
            <div key="step-welcome" className={animClass}>
              <FaultFitLogo
                size={52}
                variant="dark"
                className="shadow-[0_6px_18px_rgba(0,0,0,0.14)]"
              />
              <h1 className="mt-5 text-[32px] font-bold leading-[1.12] tracking-[-0.03em] text-black">
                Welcome to {BRAND.name}
              </h1>
              <p className="mt-2 text-[15px] leading-relaxed text-[#6e6e73]">
                Real-time form feedback built to help HYROX athletes prepare for race day.
              </p>

              <div className="mt-8 space-y-6">
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#ff0033] text-white">
                    <Timer className="h-5 w-5" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-black">
                      Avoid Race-Day Penalties
                    </h2>
                    <p className="mt-0.5 text-[14px] leading-snug text-[#6e6e73]">
                      Most athletes miss sub-1:00 or sub-1:30 because of preventable no-reps and added time.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#ff0033] text-white">
                    <Activity className="h-5 w-5" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-black">
                      All 8 HYROX Stations
                    </h2>
                    <p className="mt-0.5 text-[14px] leading-snug text-[#6e6e73]">
                      Check every workout against official standards, from SkiErg to Wall Balls.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#ff0033] text-white">
                    <Trophy className="h-5 w-5" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-black">
                      Personal Tracker &amp; Leaderboard
                    </h2>
                    <p className="mt-0.5 text-[14px] leading-snug text-[#6e6e73]">
                      Follow your progress across sets and compare results in friendly competition.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Privacy (Apple Fitness layout, zero internal details exposed) */}
          {stepIdx === 1 && (
            <div key="step-privacy" className={`${animClass} flex flex-col items-center text-center`}>
              <div className="flex h-16 w-16 items-center justify-center rounded-[20px] bg-[#ff0033]/10 text-[#ff0033]">
                <Lock className="h-8 w-8" strokeWidth={2.2} />
              </div>

              <h1 className="mt-6 text-[26px] font-bold leading-[1.18] tracking-[-0.025em] text-black">
                Your Workout Data is Private and Secure
              </h1>

              <div className="mt-4 space-y-4 text-left text-[15px] leading-[1.55] text-[#6e6e73]">
                <p>
                  All video analysis is processed locally on your device. Your camera
                  feed and workout clips never leave your phone or get uploaded to our
                  servers.
                </p>
                <p>
                  Only your workout scores, rep counts, and form feedback are stored so
                  you can track progress over time and improve the experience.
                </p>
              </div>
            </div>
          )}

          {/* STEP 3: Set Up Account (Log in / Sign up inline) */}
          {stepIdx === 2 && (
            <div key="step-account" className={animClass}>
              <h1 className="text-[30px] font-bold leading-[1.14] tracking-[-0.03em] text-black">
                {user ? "You’re Signed In" : "Set Up Your Account"}
              </h1>
              <p className="mt-1.5 text-[15px] leading-snug text-[#6e6e73]">
                {user
                  ? "Your sets and weekly streak sync automatically across devices."
                  : "Save every set, sync across devices, and join the leaderboard."}
              </p>

              {user ? (
                <div className="ios-card mt-7 flex items-center gap-3.5 p-5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#34c759]/12 text-[#34c759]">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[16px] font-semibold text-black">
                      @{user.displayName}
                    </p>
                    <p className="truncate text-[13px] text-[#6e6e73]">{user.email}</p>
                  </div>
                </div>
              ) : (
                <div className="mt-6">
                  {/* Sliding iOS segmented control */}
                  <div className="relative grid grid-cols-2 rounded-full bg-black/[0.06] p-1">
                    <div
                      aria-hidden="true"
                      className={`absolute bottom-1 top-1 w-[calc(50%-4px)] rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.08)] transition-transform duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                        authTab === "login" ? "translate-x-[calc(100%+4px)]" : "translate-x-1"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab("signup");
                        setAuthError(null);
                      }}
                      className={`relative z-10 rounded-full py-2 text-[14px] font-semibold transition-colors ${
                        authTab === "signup" ? "text-black" : "text-[#6e6e73]"
                      }`}
                    >
                      Create account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab("login");
                        setAuthError(null);
                      }}
                      className={`relative z-10 rounded-full py-2 text-[14px] font-semibold transition-colors ${
                        authTab === "login" ? "text-black" : "text-[#6e6e73]"
                      }`}
                    >
                      Sign in
                    </button>
                  </div>

                  <form
                    id="setup-auth-form"
                    onSubmit={handleAuthSubmit}
                    className="mt-5 space-y-3"
                  >
                    {authTab === "signup" ? (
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
                            className="w-full rounded-[14px] bg-white px-4 py-3 text-[16px] text-black shadow-[0_1px_2px_rgba(0,0,0,0.04)] outline-none ring-2 ring-transparent transition placeholder:text-[#aeaeb2] focus:ring-[#ff0033]/35"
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
                            className="w-full rounded-[14px] bg-white px-4 py-3 text-[16px] text-black shadow-[0_1px_2px_rgba(0,0,0,0.04)] outline-none ring-2 ring-transparent transition placeholder:text-[#aeaeb2] focus:ring-[#ff0033]/35"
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
                          className="w-full rounded-[14px] bg-white px-4 py-3 text-[16px] text-black shadow-[0_1px_2px_rgba(0,0,0,0.04)] outline-none ring-2 ring-transparent transition placeholder:text-[#aeaeb2] focus:ring-[#ff0033]/35"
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
                          minLength={authTab === "signup" ? 8 : 1}
                          autoComplete={
                            authTab === "signup" ? "new-password" : "current-password"
                          }
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            authTab === "signup" ? "At least 8 characters" : "Enter password"
                          }
                          className="w-full rounded-[14px] bg-white px-4 py-3 pr-11 text-[16px] text-black shadow-[0_1px_2px_rgba(0,0,0,0.04)] outline-none ring-2 ring-transparent transition placeholder:text-[#aeaeb2] focus:ring-[#ff0033]/35"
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

                    {authError && (
                      <p className="rounded-[12px] bg-[#ff0033]/10 px-3.5 py-2.5 text-[13px] font-medium text-[#d9002b]">
                        {authError}
                      </p>
                    )}
                  </form>
                </div>
              )}
            </div>
          )}

          {/* STEP 4: Goal Set */}
          {stepIdx === 3 && (
            <div key="step-goal" className={animClass}>
              <h1 className="text-[30px] font-bold leading-[1.14] tracking-[-0.03em] text-black">
                Set Your Goal
              </h1>
              <p className="mt-1.5 text-[15px] leading-snug text-[#6e6e73]">
                Pick what matters most for your HYROX training.
              </p>

              <div className="mt-7 space-y-3">
                {GOAL_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const selected = goal === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectGoal(opt.id)}
                      className={`ios-press ios-card flex w-full items-center gap-4 p-4 text-left transition-shadow ${
                        selected ? "ring-2 ring-[#ff0033]" : ""
                      }`}
                    >
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] transition-colors ${
                          selected
                            ? "bg-[#ff0033] text-white"
                            : "bg-[#f2f2f7] text-black"
                        }`}
                      >
                        <Icon className="h-5 w-5" strokeWidth={2.2} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[16px] font-semibold tracking-[-0.01em] text-black">
                          {opt.title}
                        </p>
                        <p className="mt-0.5 text-[13px] leading-snug text-[#6e6e73]">
                          {opt.desc}
                        </p>
                      </div>
                      <div
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                          selected
                            ? "border-[#ff0033] bg-[#ff0033] text-white"
                            : "border-[#d1d1d6] bg-transparent"
                        }`}
                        aria-hidden="true"
                      >
                        {selected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 5: How to Set Up (Camera) */}
          {stepIdx === 4 && (
            <div key="step-camera" className={animClass}>
              <h1 className="text-[30px] font-bold leading-[1.14] tracking-[-0.03em] text-black">
                How to Set Up
              </h1>
              <p className="mt-1.5 text-[15px] leading-snug text-[#6e6e73]">
                Place your phone clearly so every rep reads smoothly.
              </p>

              <div className="mt-5">
                <CameraSetupDiagram />
              </div>

              <div className="mt-6 space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ff0033]/10 text-[#ff0033]">
                    <Smartphone className="h-4.5 w-4.5" strokeWidth={2.2} />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold text-black">
                      Steady at hip height
                    </h2>
                    <p className="mt-0.5 text-[13px] leading-snug text-[#6e6e73]">
                      Prop your phone 2 to 3 meters back at a 45° side angle.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ff0033]/10 text-[#ff0033]">
                    <Maximize2 className="h-4.5 w-4.5" strokeWidth={2.2} />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold text-black">
                      Keep full body in frame
                    </h2>
                    <p className="mt-0.5 text-[13px] leading-snug text-[#6e6e73]">
                      Include head, hips, knees, ankles, and overhead arms.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#ff0033]/10 text-[#ff0033]">
                    <Sun className="h-4.5 w-4.5" strokeWidth={2.2} />
                  </div>
                  <div>
                    <h2 className="text-[15px] font-semibold text-black">
                      Even lighting
                    </h2>
                    <p className="mt-0.5 text-[13px] leading-snug text-[#6e6e73]">
                      Avoid bright windows behind you and keep the area clear.
                    </p>
                  </div>
                </div>
              </div>

              {/* Optional non-intrusive Add to Home Screen helper */}
              {!isStandalone && !installedNow && (
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={handleInstallClick}
                    className="ios-press inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#ff0033]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Add {BRAND.name} to your Home Screen
                  </button>

                  {showIosGuide && !deferredPrompt && (
                    <ol className="animate-slide-up mt-2.5 space-y-2 rounded-[16px] bg-white p-3.5 text-[13px] text-black shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
                      <li className="flex items-center gap-2.5">
                        <Share className="h-4 w-4 shrink-0 text-[#007aff]" />
                        <span>
                          Tap <strong className="font-semibold">Share</strong> in Safari
                        </span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <PlusSquare className="h-4 w-4 shrink-0 text-black" />
                        <span>
                          Choose <strong className="font-semibold">Add to Home Screen</strong>
                        </span>
                      </li>
                      <li className="flex items-center gap-2.5">
                        <Check className="h-4 w-4 shrink-0 text-[#34c759]" />
                        <span>
                          Tap <strong className="font-semibold">Add</strong>
                        </span>
                      </li>
                    </ol>
                  )}
                </div>
              )}
            </div>
          )}

          {/* STEP 6: How to Use */}
          {stepIdx === 5 && (
            <div key="step-use" className={animClass}>
              <h1 className="text-[30px] font-bold leading-[1.14] tracking-[-0.03em] text-black">
                How to Use
              </h1>
              <p className="mt-1.5 text-[15px] leading-snug text-[#6e6e73]">
                Three quick steps for every set you train.
              </p>

              <div className="mt-8 space-y-6">
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black text-white">
                    <ListChecks className="h-5 w-5" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-black">
                      1. Select your workout
                    </h2>
                    <p className="mt-0.5 text-[14px] leading-snug text-[#6e6e73]">
                      Pick any of the 8 HYROX stations to load its official race standards.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#ff0033] text-white">
                    <Video className="h-5 w-5" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-black">
                      2. Start camera for live tracking
                    </h2>
                    <p className="mt-0.5 text-[14px] leading-snug text-[#6e6e73]">
                      Get real-time form feedback as you move. Ideal for beginners learning clean reps.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black text-white">
                    <Upload className="h-5 w-5" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-black">
                      3. Or upload a video
                    </h2>
                    <p className="mt-0.5 text-[14px] leading-snug text-[#6e6e73]">
                      Record your set first, then upload to review each rep and catch penalty risks.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex items-center gap-2 text-[13px] text-[#8e8e93]">
                {modelStatus === "ready" ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-[#34c759]" />
                    <span className="font-medium text-[#6e6e73]">
                      Tracker ready on your device
                    </span>
                  </>
                ) : (
                  <span>Preparing tracker in the background...</span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Pinned bottom action area (Apple Fitness centered pill CTA) */}
      <div className="mx-auto w-full max-w-[420px] shrink-0 px-6 pt-3">
        {stepIdx === 1 && (
          <div className="mb-4 flex items-start gap-2.5 text-left text-[11.5px] leading-relaxed text-[#8e8e93]">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#ff0033]" />
            <p>
              We never sell your data or use ad trackers. You can delete your account
              and saved sets anytime.{" "}
              <Link
                href="/privacy"
                className="font-medium text-[#ff0033] hover:opacity-80"
              >
                See how your data is managed...
              </Link>
            </p>
          </div>
        )}

        {stepIdx === 2 && !user ? (
          <>
            <button
              type="submit"
              form="setup-auth-form"
              disabled={authBusy}
              className="ios-press inline-flex h-[52px] w-full items-center justify-center rounded-full bg-[#ff0033] text-[16px] font-semibold text-white shadow-[0_6px_20px_rgba(255,0,51,0.26)] disabled:opacity-60"
            >
              {authBusy
                ? authTab === "signup"
                  ? "Creating account..."
                  : "Signing in..."
                : authTab === "signup"
                  ? "Create Account"
                  : "Sign In"}
            </button>
            <button
              type="button"
              onClick={goNext}
              className="ios-press mt-2.5 inline-flex h-10 w-full items-center justify-center rounded-full text-[14px] font-medium text-[#6e6e73] hover:text-black"
            >
              Continue as guest
            </button>
          </>
        ) : stepIdx === TOTAL_STEPS - 1 ? (
          <button
            type="button"
            onClick={handleFinish}
            className="ios-press inline-flex h-[52px] w-full items-center justify-center rounded-full bg-[#ff0033] text-[16px] font-semibold text-white shadow-[0_6px_20px_rgba(255,0,51,0.26)]"
          >
            Get Started
          </button>
        ) : (
          <button
            type="button"
            onClick={goNext}
            className="ios-press inline-flex h-[52px] w-full items-center justify-center rounded-full bg-[#ff0033] text-[16px] font-semibold text-white shadow-[0_6px_20px_rgba(255,0,51,0.26)]"
          >
            Continue
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
