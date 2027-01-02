"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Share, X } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { HYROX_STATION_MAP } from "@/lib/hyrox-rules";
import type { HyroxSessionSummary } from "@/lib/pose-analyzers";

interface ShareSetCardProps {
  summary: HyroxSessionSummary;
  username?: string | null;
}

type StickerTheme = "light" | "dark";

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function formatClock(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Minimal Strava-style transparent PNG Story sticker.
 * Generous fixed vertical spacing prevents overlap on any station or rep count.
 * Zero tagline and zero website URL for clean sharing on Instagram Stories.
 */
function buildStickerCanvas(
  summary: HyroxSessionSummary,
  theme: StickerTheme,
  username?: string | null,
): HTMLCanvasElement {
  const W = 1080;
  const H = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, W, H);

  const sans =
    '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif';
  const rounded =
    'ui-rounded, "SF Pro Rounded", -apple-system, BlinkMacSystemFont, system-ui, sans-serif';

  const station = HYROX_STATION_MAP[summary.station];
  const isPenalty = station.analysisMode === "penalty_check";
  const hasFlag = summary.estimatedPenaltySec > 0 || summary.riskReps > 0;
  const isLight = theme === "light";

  const ink = isLight ? "#FFFFFF" : "#000000";
  const inkMuted = isLight ? "rgba(255,255,255,0.78)" : "rgba(0,0,0,0.62)";
  const inkSoft = isLight ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.16)";
  const cleanGreen = isLight ? "#30D158" : "#248A3D";
  const accent = isLight ? "#FF1A45" : "#FF0033";

  const applyShadow = (blur = 18, offsetY = 4) => {
    ctx.shadowColor = isLight ? "rgba(0,0,0,0.52)" : "rgba(255,255,255,0.72)";
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = offsetY;
  };
  const clearShadow = () => {
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  };

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const cx = W / 2;

  // Compact FaultFit mark only (no tagline, no URL)
  applyShadow(12, 2);
  ctx.font = `700 30px ${rounded}`;
  const brandW = ctx.measureText(BRAND.name).width;
  const iconSize = 34;
  const startX = cx - (iconSize + 12 + brandW) / 2;

  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, startX, 130, iconSize, iconSize, 9);
  ctx.stroke();

  ctx.beginPath();
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.moveTo(startX + 5, 148);
  ctx.lineTo(startX + 11, 148);
  ctx.lineTo(startX + 15, 139);
  ctx.lineTo(startX + 19, 156);
  ctx.lineTo(startX + 23, 148);
  ctx.lineTo(startX + 29, 148);
  ctx.stroke();

  clearShadow();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(startX + 19, 156, 2.8, 0, Math.PI * 2);
  ctx.fill();

  applyShadow(12, 2);
  ctx.textAlign = "left";
  ctx.fillStyle = ink;
  ctx.fillText(BRAND.name, startX + iconSize + 12, 158);

  // Station Name + Performed Reps & Time
  ctx.textAlign = "center";
  applyShadow(20, 4);
  const titleSize = station.name.length > 14 ? 70 : 88;
  ctx.font = `700 ${titleSize}px ${sans}`;
  ctx.fillText(station.name, cx, 268);

  ctx.fillStyle = inkMuted;
  ctx.font = `500 28px ${sans}`;
  ctx.fillText(
    isPenalty
      ? `${summary.totalReps} ${summary.totalReps === 1 ? "rep" : "reps"}  ·  ${summary.durationSec}s`
      : `${summary.durationSec}s checked`,
    cx,
    318,
  );

  // Hero Score (massive clear gap above & below)
  applyShadow(26, 6);
  ctx.fillStyle = ink;
  if (isPenalty) {
    ctx.font = `700 212px ${rounded}`;
    ctx.fillText(`${summary.cleanReps}/${summary.totalReps}`, cx, 536);
  } else {
    ctx.font = `700 184px ${rounded}`;
    ctx.fillText(formatClock(summary.durationSec), cx, 526);
  }

  applyShadow(12, 2);
  ctx.fillStyle = hasFlag && isPenalty ? accent : cleanGreen;
  ctx.font = `600 32px ${sans}`;
  ctx.fillText(
    isPenalty
      ? hasFlag
        ? summary.station === "wall-balls"
          ? `${summary.riskReps} flagged`
          : `+${summary.estimatedPenaltySec}s risk`
        : "Clean reps"
      : summary.topIssues.length === 0
        ? "Solid form"
        : `${summary.topIssues.length} ${summary.topIssues.length === 1 ? "cue" : "cues"}`,
    cx,
    604,
  );

  // Rep-by-rep bar strip (strictly separated from hero & stats)
  if (isPenalty && summary.reps.length > 0) {
    const stripY = 660;
    if (summary.reps.length <= 20) {
      const count = summary.reps.length;
      const gap = count > 12 ? 10 : 14;
      const barW = Math.min(54, Math.max(18, Math.floor((660 - gap * (count - 1)) / count)));
      const totalW = count * barW + (count - 1) * gap;
      const sx = cx - totalW / 2;

      applyShadow(10, 2);
      summary.reps.forEach((rep, idx) => {
        ctx.fillStyle = rep.outcome === "risk" ? accent : cleanGreen;
        drawRoundedRect(ctx, sx + idx * (barW + gap), stripY, barW, 14, 7);
        ctx.fill();
      });
    } else {
      const trackW = 540;
      const tx = cx - trackW / 2;
      const cleanFrac = summary.cleanReps / Math.max(1, summary.totalReps);
      ctx.fillStyle = accent;
      drawRoundedRect(ctx, tx, stripY, trackW, 14, 7);
      ctx.fill();
      if (cleanFrac > 0) {
        ctx.fillStyle = cleanGreen;
        drawRoundedRect(ctx, tx, stripY, trackW * cleanFrac, 14, 7);
        ctx.fill();
      }
    }
  }

  // Three-column metrics row (plenty of vertical breathing room!)
  const valY = 812;
  const lblY = 856;
  let stats: Array<{ label: string; value: string }>;

  if (isPenalty) {
    const cleanPct =
      summary.totalReps > 0
        ? `${Math.round((summary.cleanReps / summary.totalReps) * 100)}%`
        : "—";
    const rpm =
      summary.durationSec >= 2 && summary.totalReps >= 1
        ? `${Math.round((summary.totalReps / summary.durationSec) * 60)} rpm`
        : "—";
    const depthNums = summary.reps
      .map((r) => r.depthMetric)
      .filter((v): v is number => typeof v === "number");
    const avgDepth =
      depthNums.length > 0
        ? Math.round(depthNums.reduce((a, b) => a + b, 0) / depthNums.length)
        : null;

    let thirdLabel = "Tempo";
    let thirdVal = summary.avgTempoSec ? `${summary.avgTempoSec.toFixed(1)}s` : "—";
    if (avgDepth !== null) {
      if (summary.station === "wall-balls") {
        thirdLabel = "Depth";
        thirdVal = `${avgDepth}°`;
      } else if (summary.station === "sandbag-lunges") {
        thirdLabel = "Lean";
        thirdVal = `${avgDepth}°`;
      } else if (summary.station === "burpee-broad-jumps") {
        thirdLabel = "Drop";
        thirdVal = `${avgDepth}%`;
      }
    }

    stats = [
      { label: "Clean", value: cleanPct },
      { label: "Pace", value: rpm },
      { label: thirdLabel, value: thirdVal },
    ];
  } else {
    stats = [
      { label: "Time", value: `${summary.durationSec}s` },
      { label: "Cues", value: `${summary.topIssues.length}` },
      { label: "Form", value: summary.topIssues.length === 0 ? "Solid" : "Check" },
    ];
  }

  const colW = 280;
  clearShadow();
  ctx.fillStyle = inkSoft;
  ctx.fillRect(cx - colW / 2, valY - 42, 2, 76);
  ctx.fillRect(cx + colW / 2, valY - 42, 2, 76);

  applyShadow(14, 3);
  stats.forEach((cell, idx) => {
    const x = cx + (idx - 1) * colW;
    ctx.fillStyle = ink;
    ctx.font = `700 54px ${rounded}`;
    ctx.fillText(cell.value, x, valY);

    ctx.fillStyle = inkMuted;
    ctx.font = `500 24px ${sans}`;
    ctx.fillText(cell.label, x, lblY);
  });

  // Optional athlete handle only (no tagline, no website URL)
  if (username) {
    applyShadow(12, 2);
    ctx.fillStyle = inkMuted;
    ctx.font = `500 26px ${sans}`;
    ctx.fillText(`@${username}`, cx, 944);
  }

  return canvas;
}

async function buildShareStickerBlob(
  summary: HyroxSessionSummary,
  theme: StickerTheme,
  username?: string | null,
): Promise<Blob | null> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {}
  }
  const canvas = buildStickerCanvas(summary, theme, username);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

export function ShareSetCard({ summary, username }: ShareSetCardProps) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<StickerTheme>("light");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [stickerBlob, setStickerBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const renderPreview = useCallback(
    async (selectedTheme: StickerTheme) => {
      setBusy(true);
      try {
        const blob = await buildShareStickerBlob(summary, selectedTheme, username);
        if (!blob) return;
        setStickerBlob(blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
      } finally {
        setBusy(false);
      }
    },
    [summary, username],
  );

  useEffect(() => {
    if (!open) return;
    renderPreview(theme);
  }, [open, theme, renderPreview]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const fileName = `${BRAND.name.toLowerCase()}-${summary.station}-${summary.cleanReps}of${summary.totalReps}-${theme}.png`;

  const handleShare = async () => {
    const blob = stickerBlob ?? (await buildShareStickerBlob(summary, theme, username));
    if (!blob) return;
    const file = new File([blob], fileName, { type: "image/png" });

    try {
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({ files: [file] });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
      setStatusMsg("Saved");
      setTimeout(() => setStatusMsg(null), 2000);
    } catch {
      // Canceled share sheet
    }
  };

  const handleCopy = async () => {
    const blob = stickerBlob ?? (await buildShareStickerBlob(summary, theme, username));
    if (!blob) return;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
        setStatusMsg("Copied");
        setTimeout(() => setStatusMsg(null), 2000);
        return;
      }
    } catch {
      // Fallback
    }
    await handleShare();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ios-press inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-4 text-[13px] font-semibold text-black"
      >
        <Share className="h-3.5 w-3.5" />
        Share
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Share Sticker"
            className="animate-backdrop-in fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-0 backdrop-blur-md sm:items-center sm:p-4"
            onClick={() => setOpen(false)}
          >
            <div
              className="animate-sheet-in w-full max-w-[360px] rounded-t-[28px] bg-white px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl sm:rounded-[28px] sm:pb-5 sm:pt-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#d1d1d6] sm:hidden" />

              <div className="flex items-center justify-between pb-3">
                <div>
                  <h3 className="text-[17px] font-bold tracking-[-0.015em] text-black">
                    Story Sticker
                  </h3>
                  <p className="text-[12px] text-[#6e6e73]">
                    Transparent PNG for Instagram Stories
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close sticker preview"
                  className="ios-press flex h-8 w-8 items-center justify-center rounded-full bg-[#f2f2f7] text-[#6e6e73] hover:text-black"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div
                className="relative mx-auto aspect-square max-h-[46vh] w-full overflow-hidden rounded-[20px]"
                style={{
                  backgroundColor: theme === "light" ? "#1c1c1e" : "#ececf1",
                  backgroundImage:
                    theme === "light"
                      ? "linear-gradient(45deg, #141416 25%, transparent 25%), linear-gradient(-45deg, #141416 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #141416 75%), linear-gradient(-45deg, transparent 75%, #141416 75%)"
                      : "linear-gradient(45deg, #e1e1e8 25%, transparent 25%), linear-gradient(-45deg, #e1e1e8 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e1e1e8 75%), linear-gradient(-45deg, transparent 75%, #e1e1e8 75%)",
                  backgroundSize: "24px 24px",
                  backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0",
                }}
              >
                {previewUrl && !busy ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt={`Transparent ${BRAND.name} sticker`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-[13px] font-medium text-[#8e8e93]">
                    Rendering...
                  </div>
                )}
              </div>

              <div className="relative mt-3.5 grid grid-cols-2 rounded-full bg-[#f2f2f7] p-1">
                <div
                  aria-hidden="true"
                  className={`absolute bottom-1 top-1 w-[calc(50%-4px)] rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.08)] transition-transform duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    theme === "dark" ? "translate-x-[calc(100%+4px)]" : "translate-x-1"
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setTheme("light")}
                  className={`relative z-10 rounded-full py-1.5 text-[13px] font-semibold transition-colors ${
                    theme === "light" ? "text-black" : "text-[#6e6e73]"
                  }`}
                >
                  White ink
                </button>
                <button
                  type="button"
                  onClick={() => setTheme("dark")}
                  className={`relative z-10 rounded-full py-1.5 text-[13px] font-semibold transition-colors ${
                    theme === "dark" ? "text-black" : "text-[#6e6e73]"
                  }`}
                >
                  Dark ink
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={busy}
                  className="ios-press inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#f2f2f7] text-[14px] font-semibold text-black disabled:opacity-50"
                >
                  {statusMsg === "Copied" ? (
                    <>
                      <Check className="h-4 w-4 text-[#34c759]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  disabled={busy}
                  className="ios-press inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#ff0033] text-[14px] font-semibold text-white disabled:opacity-50"
                >
                  {statusMsg === "Saved" ? (
                    <>
                      <Check className="h-4 w-4" />
                      Saved
                    </>
                  ) : (
                    <>
                      <Share className="h-4 w-4" />
                      Share
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
