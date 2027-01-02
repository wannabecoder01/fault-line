"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Sparkles,
  X,
} from "lucide-react";
import { FaultLineLogo } from "./FaultLineLogo";

const GUIDE_SEEN_KEY = "faultline_guide_seen_v1";

interface HowToUseCardProps {
  modelStatus: "unloaded" | "loading" | "ready" | "error";
  open: boolean;
  onClose: () => void;
  onAutoOpen: () => void;
}

const SLIDES = [
  {
    id: "placement",
    step: "Step 1 of 3",
    eyebrow: "Camera setup",
    title: "Set your phone right",
    tone: "neutral" as const,
    icon: Camera,
    points: [
      { bold: "2–3 m back", text: "at hip height on a steady surface" },
      { bold: "Side or 45° angle", text: "for clear depth and joint reads" },
      { bold: "Head to feet", text: "keep your full body inside the frame" },
    ],
  },
  {
    id: "avoid",
    step: "Step 2 of 3",
    eyebrow: "Accuracy check",
    title: "What to avoid",
    tone: "warn" as const,
    icon: AlertTriangle,
    points: [
      { bold: "Backlighting", text: "avoid bright windows right behind you" },
      { bold: "Cropped limbs", text: "don’t cut off ankles, hips, or arms" },
      { bold: "Crowd & shake", text: "keep the lens still with a clear lane" },
      { bold: "Baggy dark gear", text: "let hips and knees show cleanly" },
    ],
  },
  {
    id: "results",
    step: "Step 3 of 3",
    eyebrow: "Best results",
    title: "Train, check, share",
    tone: "neutral" as const,
    icon: Sparkles,
    points: [
      { bold: "5–15 sec clips", text: "record one crisp set in bright light" },
      { bold: "Check every rep", text: "upload a video or use live camera" },
      { bold: "Post your sticker", text: "drop a transparent PNG on your Story" },
    ],
  },
] as const;

export function HowToUseCard({
  modelStatus,
  open,
  onClose,
  onAutoOpen,
}: HowToUseCardProps) {
  const [checkedStorage, setCheckedStorage] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [phase, setPhase] = useState<"carousel" | "loading">("carousel");
  const [progress, setProgress] = useState(12);
  const [showFallbackSkip, setShowFallbackSkip] = useState(false);

  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const isHorizontalSwipeRef = useRef<boolean | null>(null);

  // Auto-open once for first-time visitors right as the initial splash fades out
  // so tracker assets download quietly while the user swipes through the guide.
  useEffect(() => {
    if (checkedStorage) return;
    setCheckedStorage(true);
    try {
      const seen = localStorage.getItem(GUIDE_SEEN_KEY);
      if (seen) return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      onAutoOpen();
    }, 1150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset to slide 1 whenever reopened from "How to use"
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
      if (e.key === "ArrowRight") setSlideIdx((i) => Math.min(SLIDES.length - 1, i + 1));
      if (e.key === "ArrowLeft") setSlideIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, phase, finishAndClose]);

  // Goal-gradient progress bar while finishing background tracker preload.
  // Jumps quickly early, eases smoothly toward 92%, and snaps to 100% the instant ready.
  useEffect(() => {
    if (!open || phase !== "loading") return;

    if (modelStatus === "ready") {
      // Never step backward if progress already climbed while waiting; otherwise sweep cleanly.
      setProgress((prev) => (prev < 24 ? 24 : prev));
      const t1 = window.setTimeout(() => setProgress((prev) => (prev < 72 ? 72 : prev)), 180);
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
      const t = window.setTimeout(finishAndClose, 600);
      return () => window.clearTimeout(t);
    }

    setProgress(18);
    const startMs = Date.now();
    const interval = window.setInterval(() => {
      const elapsed = (Date.now() - startMs) / 1000;
      setProgress((prev) => {
        if (prev >= 92) return 92;
        if (prev < 42) return Math.min(92, prev + 8);
        if (prev < 72) return Math.min(92, prev + 4);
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

    // Gentle resistance when pulling past first or last slide
    const atEdge =
      (slideIdx === 0 && dx > 0) || (slideIdx === SLIDES.length - 1 && dx < 0);
    setDragOffsetPx(atEdge ? dx * 0.28 : dx);
  };

  const handleTouchEnd = () => {
    if (touchStartXRef.current !== null && isHorizontalSwipeRef.current) {
      if (dragOffsetPx <= -55 && slideIdx < SLIDES.length - 1) {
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

  // ── Full-screen white loading handoff (runs after hitting Enter on Slide 3) ─
  if (phase === "loading") {
    const statusText =
      modelStatus === "ready" || progress >= 100
        ? "Ready — let’s train."
        : progress < 40
          ? "Starting movement tracker…"
          : progress < 72
            ? "Caching pose model on your device…"
            : "Almost ready — first load only…";

    return createPortal(
      <div
        role="status"
        aria-live="polite"
        className="fixed inset-0 z-[95] flex flex-col items-center justify-center bg-[#f7f7f4] px-6"
      >
        <div className="flex w-full max-w-[300px] flex-col items-center text-center">
          <FaultLineLogo size={64} variant="dark" className="rounded-xl shadow-xs" />

          <h2 className="mt-5 text-3xl font-semibold tracking-tight text-[#141413]">
            Fault Line
          </h2>
          <p className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.24em] text-[#686762]">
            1% better everyday
          </p>

          {/* Psychological goal-gradient progress bar */}
          <div className="mt-8 w-full">
            <div className="mb-2 flex items-center justify-between font-mono text-[11px] text-[#52514c]">
              <span>{statusText}</span>
              <span className="font-semibold tabular-nums text-[#141413]">
                {Math.round(progress)}%
              </span>
            </div>
            <div className="h-[5px] w-full overflow-hidden rounded-full bg-[#e6e4de]">
              <div
                className="h-full rounded-full bg-[#D20A2E] transition-all duration-300 ease-out"
                style={{ width: `${Math.min(100, Math.max(8, progress))}%` }}
              />
            </div>
          </div>

          <p className="mt-4 font-mono text-[10px] text-[#8d8c86]">
            Saved locally after this — future opens are instant
          </p>

          {showFallbackSkip && (
            <button
              type="button"
              onClick={finishAndClose}
              className="mt-6 text-xs font-medium text-[#686762] underline underline-offset-4 transition hover:text-[#141413]"
            >
              Continue anyway
            </button>
          )}
        </div>
      </div>,
      document.body,
    );
  }

  // ── Clean Swipeable 3-Card Carousel ─────────────────────────────────────────
  const isLast = slideIdx === SLIDES.length - 1;
  const pctComplete = Math.round(((slideIdx + 1) / SLIDES.length) * 100);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="How to use Fault Line"
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={finishAndClose}
    >
      <div
        className="w-full max-w-[380px] overflow-hidden rounded-2xl border border-[#e6e4de] bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top segmented progress bar (Story / psychological commitment style) */}
        <div className="flex items-center gap-1.5">
          {SLIDES.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Go to ${s.step}`}
              onClick={() => setSlideIdx(idx)}
              className="h-1 flex-1 overflow-hidden rounded-full bg-[#eceae3]"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ease-out ${
                  idx <= slideIdx ? "w-full bg-[#141413]" : "w-0 bg-[#141413]"
                }`}
              />
            </button>
          ))}
        </div>

        {/* Minimal header row */}
        <div className="mt-3 flex items-center justify-between">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#8d8c86]">
            {SLIDES[slideIdx].step} · {pctComplete}%
          </span>
          <button
            type="button"
            onClick={finishAndClose}
            aria-label="Close guide"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#8d8c86] transition hover:bg-[#f1f0ec] hover:text-[#141413]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Swipeable horizontal track */}
        <div
          className="mt-3 overflow-hidden touch-pan-y select-none"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <div
            className={`flex ${
              dragOffsetPx === 0
                ? "transition-transform duration-300 ease-out"
                : ""
            }`}
            style={{
              transform: `translateX(calc(-${slideIdx * 100}% + ${dragOffsetPx}px))`,
            }}
          >
            {SLIDES.map((slide) => {
              const Icon = slide.icon;
              const isWarn = slide.tone === "warn";
              return (
                <div key={slide.id} className="w-full shrink-0 px-0.5 py-1">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl border ${
                      isWarn
                        ? "border-[#D20A2E]/20 bg-[#D20A2E]/[0.06] text-[#D20A2E]"
                        : "border-[#e6e4de] bg-[#f7f7f4] text-[#141413]"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>

                  <p className="mt-4 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#8d8c86]">
                    {slide.eyebrow}
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#141413]">
                    {slide.title}
                  </h2>

                  <ul className="mt-5 space-y-3">
                    {slide.points.map((pt) => (
                      <li
                        key={pt.bold}
                        className="flex items-start gap-2.5 text-[14px] leading-snug text-[#454440]"
                      >
                        <span
                          className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                            isWarn ? "bg-[#D20A2E]" : "bg-[#141413]"
                          }`}
                        />
                        <span>
                          <strong className="font-semibold text-[#141413]">
                            {pt.bold}
                          </strong>{" "}
                          — {pt.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>

        {/* Quiet background status hint */}
        <div className="mt-6 flex items-center justify-between border-t border-[#f0efe9] pt-3 text-[11px]">
          {modelStatus === "ready" ? (
            <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.06em] text-[#52514c]">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#141413]" />
              Tracker ready
            </span>
          ) : (
            <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#8d8c86]">
              Warming up in background…
            </span>
          )}
          <span className="font-mono text-[10px] text-[#a3a19b]">
            Swipe or tap
          </span>
        </div>

        {/* Navigation controls */}
        <div className="mt-3 flex items-center gap-2">
          {slideIdx > 0 ? (
            <button
              type="button"
              onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              aria-label="Previous slide"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#d6d3cb] bg-white text-[#141413] transition hover:border-[#141413]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={finishAndClose}
              className="inline-flex h-10 items-center justify-center rounded-md px-3 text-xs font-medium text-[#8d8c86] transition hover:text-[#141413]"
            >
              Skip
            </button>
          )}

          {isLast ? (
            <button
              type="button"
              onClick={handleEnter}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#141413] px-4 text-xs font-semibold text-white transition hover:bg-[#2a2a28]"
            >
              Enter Fault Line
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSlideIdx((i) => Math.min(SLIDES.length - 1, i + 1))}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#141413] px-4 text-xs font-semibold text-white transition hover:bg-[#2a2a28]"
            >
              Next
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
