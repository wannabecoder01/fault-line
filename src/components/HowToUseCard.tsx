"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Download,
  PlusSquare,
  Share,
  Smartphone,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { BRAND } from "@/lib/brand";
import type { ClientUser } from "./AuthModal";
import { FaultFitLogo } from "./FaultLineLogo";

const GUIDE_SEEN_KEY = "faultline_guide_seen_v1";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface HowToUseCardProps {
  modelStatus: "unloaded" | "loading" | "ready" | "error";
  user: ClientUser | null;
  open: boolean;
  onClose: () => void;
  onAutoOpen: () => void;
  onOpenAuth: (tab: "login" | "signup") => void;
}

const TOTAL_SLIDES = 4;

export function HowToUseCard({
  modelStatus,
  user,
  open,
  onClose,
  onAutoOpen,
  onOpenAuth,
}: HowToUseCardProps) {
  const [checkedStorage, setCheckedStorage] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [phase, setPhase] = useState<"carousel" | "loading">("carousel");
  const [progress, setProgress] = useState(14);
  const [showFallbackSkip, setShowFallbackSkip] = useState(false);

  // Install prompt detection (1-tap native prompt on Android/Chrome, iOS Safari sheet on iPhone)
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [installedNow, setInstalledNow] = useState(false);

  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const isHorizontalSwipeRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const standalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(Boolean(standalone));
    setIsIos(/iPad|iPhone|iPod/i.test(navigator.userAgent));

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

  // Auto-open once for first-time visitors right after splash fades so assets preload quietly.
  useEffect(() => {
    if (checkedStorage) return;
    setCheckedStorage(true);
    try {
      if (localStorage.getItem(GUIDE_SEEN_KEY)) return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => onAutoOpen(), 1100);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (open) {
      setSlideIdx(0);
      setDragOffsetPx(0);
      setPhase("carousel");
      setShowFallbackSkip(false);
    }
  }, [open]);

  const finishAndClose = useCallback(() => {
    try {
      localStorage.setItem(GUIDE_SEEN_KEY, "1");
    } catch {}
    setPhase("carousel");
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase === "loading") return;
      if (e.key === "Escape") finishAndClose();
      if (e.key === "ArrowRight")
        setSlideIdx((i) => Math.min(TOTAL_SLIDES - 1, i + 1));
      if (e.key === "ArrowLeft") setSlideIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, phase, finishAndClose]);

  // Goal-gradient progress bar while tracker warms up in the background.
  useEffect(() => {
    if (!open || phase !== "loading") return;

    if (modelStatus === "ready") {
      setProgress((prev) => (prev < 28 ? 28 : prev));
      const t1 = window.setTimeout(
        () => setProgress((prev) => (prev < 74 ? 74 : prev)),
        180,
      );
      const t2 = window.setTimeout(() => setProgress(100), 460);
      const t3 = window.setTimeout(finishAndClose, 820);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
        window.clearTimeout(t3);
      };
    }

    if (modelStatus === "error") {
      setProgress(100);
      const t = window.setTimeout(finishAndClose, 500);
      return () => window.clearTimeout(t);
    }

    setProgress(18);
    const startMs = Date.now();
    const interval = window.setInterval(() => {
      const elapsed = (Date.now() - startMs) / 1000;
      setProgress((prev) => {
        if (prev >= 92) return 92;
        if (prev < 45) return Math.min(92, prev + 8);
        if (prev < 74) return Math.min(92, prev + 4);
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

  const handleEnter = () => {
    let firstTime = true;
    try {
      firstTime = !localStorage.getItem(GUIDE_SEEN_KEY);
      localStorage.setItem(GUIDE_SEEN_KEY, "1");
    } catch {}
    if (!firstTime && modelStatus === "ready") {
      onClose();
      return;
    }
    setPhase("loading");
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => null);
    if (choice?.outcome === "accepted") {
      setInstalledNow(true);
      setIsStandalone(true);
    }
    setDeferredPrompt(null);
  };

  const handleAuthFromGuide = (tab: "login" | "signup") => {
    try {
      localStorage.setItem(GUIDE_SEEN_KEY, "1");
    } catch {}
    onClose();
    onOpenAuth(tab);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
    isHorizontalSwipeRef.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const dx = e.touches[0].clientX - touchStartXRef.current;
    const dy = e.touches[0].clientY - touchStartYRef.current;

    if (isHorizontalSwipeRef.current === null) {
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
        isHorizontalSwipeRef.current = Math.abs(dx) > Math.abs(dy);
      }
    }
    if (!isHorizontalSwipeRef.current) return;

    const atEdge =
      (slideIdx === 0 && dx > 0) || (slideIdx === TOTAL_SLIDES - 1 && dx < 0);
    setDragOffsetPx(atEdge ? dx * 0.25 : dx);
  };

  const handleTouchEnd = () => {
    if (touchStartXRef.current !== null && isHorizontalSwipeRef.current) {
      if (dragOffsetPx <= -55 && slideIdx < TOTAL_SLIDES - 1) {
        setSlideIdx((i) => i + 1);
      } else if (dragOffsetPx >= 55 && slideIdx > 0) {
        setSlideIdx((i) => i - 1);
      }
    }
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    isHorizontalSwipeRef.current = null;
    setDragOffsetPx(0);
  };

  if (!open || typeof document === "undefined") return null;

  // Full-screen Apple-style loading handoff after final slide
  if (phase === "loading") {
    const statusText =
      modelStatus === "ready" || progress >= 100
        ? "Ready"
        : progress < 42
          ? "Starting tracker..."
          : progress < 74
            ? "Saving model to device..."
            : "Almost done...";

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
          <p className="mt-1 text-[13px] font-medium text-[#6e6e73]">
            {BRAND.tagline}
          </p>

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

  const isLast = slideIdx === TOTAL_SLIDES - 1;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Welcome to ${BRAND.name}`}
      className="animate-backdrop-in fixed inset-0 z-[85] flex items-end justify-center bg-black/45 p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClick={finishAndClose}
    >
      <div
        className="animate-sheet-in w-full max-w-[400px] overflow-hidden rounded-t-[28px] bg-white px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-[28px] sm:pb-6 sm:pt-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* iOS grab handle */}
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#d1d1d6] sm:hidden" />

        {/* Slim top story-style progress segments */}
        <div className="flex items-center gap-1.5">
          {Array.from({ length: TOTAL_SLIDES }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`Slide ${idx + 1}`}
              onClick={() => setSlideIdx(idx)}
              className="h-1 flex-1 overflow-hidden rounded-full bg-[#e5e5ea]"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ease-out ${
                  idx <= slideIdx ? "w-full bg-black" : "w-0 bg-black"
                }`}
              />
            </button>
          ))}
        </div>

        {/* Dismiss row */}
        <div className="mt-2.5 flex items-center justify-between">
          <span className="text-[12px] font-medium text-[#8e8e93]">
            {slideIdx + 1} of {TOTAL_SLIDES}
          </span>
          <button
            type="button"
            onClick={finishAndClose}
            aria-label="Close"
            className="ios-press flex h-7 w-7 items-center justify-center rounded-full bg-[#f2f2f7] text-[#6e6e73] hover:text-black"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Swipeable track */}
        <div
          className="mt-2 overflow-hidden touch-pan-y select-none"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <div
            className={`flex ${
              dragOffsetPx === 0
                ? "transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]"
                : ""
            }`}
            style={{
              transform: `translateX(calc(-${slideIdx * 100}% + ${dragOffsetPx}px))`,
            }}
          >
            {/* Slide 1: Camera placement */}
            <div className="w-full shrink-0 py-2 pr-1">
              <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#f2f2f7] text-black">
                <Camera className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-[26px] font-bold leading-tight tracking-[-0.025em] text-black">
                Set up your camera
              </h2>
              <p className="mt-1.5 text-[15px] leading-snug text-[#6e6e73]">
                A clean angle gives you reliable rep and fault calls.
              </p>

              <div className="mt-5 divide-y divide-[#e5e5ea] rounded-[16px] bg-[#f2f2f7] px-4">
                <div className="py-3 text-[15px] text-black">
                  <span className="font-semibold">2 to 3 m back</span> at hip height
                </div>
                <div className="py-3 text-[15px] text-black">
                  <span className="font-semibold">Side or 45° angle</span> on a steady stand
                </div>
                <div className="py-3 text-[15px] text-black">
                  <span className="font-semibold">Head to feet</span> fully in frame
                </div>
              </div>
            </div>

            {/* Slide 2: What to avoid */}
            <div className="w-full shrink-0 py-2 pr-1">
              <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#ff0033]/10 text-[#ff0033]">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-[26px] font-bold leading-tight tracking-[-0.025em] text-black">
                Avoid bad reads
              </h2>
              <p className="mt-1.5 text-[15px] leading-snug text-[#6e6e73]">
                These are the most common reasons a clip miscounts.
              </p>

              <div className="mt-5 divide-y divide-[#e5e5ea] rounded-[16px] bg-[#f2f2f7] px-4">
                <div className="py-3 text-[15px] text-black">
                  Bright windows behind you or dark shadows
                </div>
                <div className="py-3 text-[15px] text-black">
                  Cutting off ankles, hips, or overhead arms
                </div>
                <div className="py-3 text-[15px] text-black">
                  Shaky handheld filming or people crossing
                </div>
                <div className="py-3 text-[15px] text-black">
                  Baggy dark clothes hiding knee lines
                </div>
              </div>
            </div>

            {/* Slide 3: Add to Home Screen (native iOS & Android flows) */}
            <div className="w-full shrink-0 py-2 pr-1">
              <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-black text-white">
                <Smartphone className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-[26px] font-bold leading-tight tracking-[-0.025em] text-black">
                Add to Home Screen
              </h2>
              <p className="mt-1.5 text-[15px] leading-snug text-[#6e6e73]">
                Opens full-screen like a native app with no browser bar.
              </p>

              <div className="mt-5 rounded-[16px] bg-[#f2f2f7] p-4">
                {isStandalone || installedNow ? (
                  <div className="flex items-center gap-3 py-2 text-[15px] font-medium text-black">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#34c759]" />
                    Already installed on your Home Screen.
                  </div>
                ) : deferredPrompt ? (
                  <div className="space-y-3">
                    <p className="text-[14px] text-[#6e6e73]">
                      Install {BRAND.name} in one tap for faster opens and gym access.
                    </p>
                    <button
                      type="button"
                      onClick={handleInstallClick}
                      className="ios-press inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-black text-[15px] font-semibold text-white"
                    >
                      <Download className="h-4 w-4" />
                      Add to Home Screen
                    </button>
                  </div>
                ) : (
                  <ol className="space-y-3 text-[15px] text-black">
                    <li className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-white shadow-xs">
                        <Share className="h-4 w-4 text-[#007aff]" />
                      </span>
                      <span>
                        Tap <strong className="font-semibold">Share</strong> in Safari
                        {isIos ? " at the bottom" : ""}
                      </span>
                    </li>
                    <li className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-white shadow-xs">
                        <PlusSquare className="h-4 w-4 text-black" />
                      </span>
                      <span>
                        Pick <strong className="font-semibold">Add to Home Screen</strong>
                      </span>
                    </li>
                    <li className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-white shadow-xs">
                        <Check className="h-4 w-4 text-[#34c759]" />
                      </span>
                      <span>
                        Tap <strong className="font-semibold">Add</strong>
                      </span>
                    </li>
                  </ol>
                )}
              </div>
            </div>

            {/* Slide 4: Optional Account (Apple HIG style) */}
            <div className="w-full shrink-0 py-2 pr-1">
              <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-[#f2f2f7] text-black">
                {user ? (
                  <UserCheck className="h-6 w-6 text-[#34c759]" />
                ) : (
                  <UserPlus className="h-6 w-6" />
                )}
              </div>
              <h2 className="mt-4 text-[26px] font-bold leading-tight tracking-[-0.025em] text-black">
                {user ? "You're all set" : "Save your progress"}
              </h2>
              <p className="mt-1.5 text-[15px] leading-snug text-[#6e6e73]">
                {user
                  ? `Signed in as @${user.displayName}. Your sets sync automatically.`
                  : "Keep your history across devices and appear on the leaderboard."}
              </p>

              <div className="mt-5 space-y-2.5">
                {user ? (
                  <div className="flex items-center gap-2.5 rounded-[16px] bg-[#34c759]/10 px-4 py-3.5 text-[14px] font-medium text-[#1b7f36]">
                    <CheckCircle2 className="h-5 w-5 shrink-0" />
                    Synced and ready to train
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAuthFromGuide("signup")}
                      className="ios-press inline-flex h-12 w-full items-center justify-center rounded-full bg-[#ff0033] text-[15px] font-semibold text-white"
                    >
                      Create free account
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAuthFromGuide("login")}
                      className="ios-press inline-flex h-12 w-full items-center justify-center rounded-full bg-[#f2f2f7] text-[15px] font-semibold text-black"
                    >
                      Sign in
                    </button>
                    <p className="pt-1 text-center text-[12px] text-[#8e8e93]">
                      Or tap below to start right away as a guest.
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer status + primary button */}
        <div className="mt-5 flex items-center justify-between text-[12px] text-[#8e8e93]">
          <span className="inline-flex items-center gap-1.5">
            {modelStatus === "ready" ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-[#34c759]" />
                <span className="font-medium text-[#6e6e73]">Tracker ready</span>
              </>
            ) : (
              <span>Preparing tracker...</span>
            )}
          </span>
          <span>Swipe to browse</span>
        </div>

        <div className="mt-3 flex items-center gap-2.5">
          {slideIdx > 0 ? (
            <button
              type="button"
              onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              className="ios-press inline-flex h-12 items-center justify-center rounded-full bg-[#f2f2f7] px-5 text-[15px] font-semibold text-black"
            >
              Back
            </button>
          ) : (
            <button
              type="button"
              onClick={finishAndClose}
              className="ios-press inline-flex h-12 items-center justify-center rounded-full px-4 text-[15px] font-medium text-[#6e6e73]"
            >
              Skip
            </button>
          )}

          {isLast ? (
            <button
              type="button"
              onClick={handleEnter}
              className="ios-press inline-flex h-12 flex-1 items-center justify-center rounded-full bg-black text-[15px] font-semibold text-white"
            >
              {user ? "Start Training" : "Continue as Guest"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSlideIdx((i) => Math.min(TOTAL_SLIDES - 1, i + 1))}
              className="ios-press inline-flex h-12 flex-1 items-center justify-center rounded-full bg-black text-[15px] font-semibold text-white"
            >
              Next
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
