"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";

const GUIDE_SEEN_KEY = "faultline_guide_seen_v1";

interface HowToUseCardProps {
  modelStatus: "unloaded" | "loading" | "ready" | "error";
  open: boolean;
  onClose: () => void;
  onAutoOpen: () => void;
}

export function HowToUseCard({
  modelStatus,
  open,
  onClose,
  onAutoOpen,
}: HowToUseCardProps) {
  const [checkedStorage, setCheckedStorage] = useState(false);

  // Auto-open once for first-time visitors right as the splash screen fades out
  // so the ~5s first-time tracker download runs quietly in the background.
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

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleDismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleDismiss = () => {
    try {
      localStorage.setItem(GUIDE_SEEN_KEY, "1");
    } catch {}
    onClose();
  };

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="How to use Fault Line"
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={handleDismiss}
    >
      <div
        className="w-full max-w-[380px] rounded-xl border border-[#e6e4de] bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[#f0efe9] pb-3">
          <div>
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#8d8c86]">
              Quick Setup Guide
            </p>
            <h2 className="mt-0.5 text-lg font-semibold tracking-tight text-[#141413]">
              Get accurate form checks
            </h2>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Close quick setup guide"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#686762] transition hover:bg-[#f1f0ec] hover:text-[#141413]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Compact Guidance Blocks */}
        <div className="mt-4 space-y-3 text-xs leading-relaxed">
          <div className="flex items-start gap-3 rounded-lg border border-[#e6e4de] bg-[#fafaf8] p-3">
            <Camera className="mt-0.5 h-4 w-4 shrink-0 text-[#141413]" />
            <div>
              <p className="font-semibold text-[#141413]">Camera placement</p>
              <p className="mt-0.5 text-[#52514c]">
                Prop your phone <strong>2–3 m back</strong> at hip height,{" "}
                <strong>side or 45° angle</strong>, with your whole body (head
                to feet) inside the frame.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg border border-[#D20A2E]/20 bg-[#D20A2E]/[0.04] p-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D20A2E]" />
            <div>
              <p className="font-semibold text-[#141413]">What to avoid</p>
              <ul className="mt-0.5 space-y-0.5 text-[#52514c]">
                <li>• Strong backlighting or standing in dark shadows</li>
                <li>• Cropping out ankles, hips, or overhead arms</li>
                <li>• Shaky handheld filming or people crossing in front</li>
                <li>• Very baggy dark clothes hiding knee/hip lines</li>
              </ul>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg border border-[#e6e4de] bg-[#fafaf8] p-3">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#141413]" />
            <div>
              <p className="font-semibold text-[#141413]">Best results</p>
              <p className="mt-0.5 text-[#52514c]">
                Record <strong>5–15s per set</strong> (bright lighting), upload
                or use live camera, then share your transparent{" "}
                <strong>faultline.fit</strong> Story sticker.
              </p>
            </div>
          </div>
        </div>

        {/* Live Background Tracker Status */}
        <div className="mt-4 rounded-lg border border-[#e6e4de] bg-[#f7f7f4] px-3 py-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            {modelStatus === "ready" ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#141413]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#141413]" />
                Tracker ready · cached on device
              </span>
            ) : modelStatus === "error" ? (
              <span className="font-medium text-[#a80824]">
                Preload failed — you can retry inside the app
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#52514c]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D20A2E]" />
                Loading tracker in background (first visit only)…
              </span>
            )}
          </div>
          {modelStatus !== "ready" && modelStatus !== "error" && (
            <div className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-[#e6e4de]">
              <div className="h-full w-2/5 animate-pulse rounded-full bg-[#D20A2E]" />
            </div>
          )}
        </div>

        {/* Dismiss CTA */}
        <button
          type="button"
          onClick={handleDismiss}
          className="mt-4 inline-flex h-10 w-full items-center justify-center rounded-md bg-[#141413] px-4 text-xs font-medium text-white transition hover:bg-[#2a2a28]"
        >
          {modelStatus === "ready" ? "Got it — let's train" : "Enter Fault Line"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
