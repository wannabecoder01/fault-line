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

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    const day = d.getDate();
    const month = d.toLocaleString("en-US", { month: "short" });
    return `${day} ${month} ${d.getFullYear()}`;
  } catch {
    return "";
  }
}

function getShortTrendTag(summary: HyroxSessionSummary): string | null {
  const drift = summary.fatigueDriftNote ?? "";
  if (drift) {
    if (/held steady|held across|solid posture/i.test(drift)) return "Depth steady";
    if (/fatigue drift.*shallower/i.test(drift)) return "Depth faded late";
    if (/fatigue drift.*leaned/i.test(drift)) return "Lean drift late";
    if (/fatigue drift.*drop/i.test(drift)) return "Drop faded late";
  }
  const tempo = summary.tempoNote ?? "";
  if (/consistent pace/i.test(tempo)) return "Even pace";
  if (/sped up/i.test(tempo)) return "Negative split";
  if (/slowed late/i.test(tempo)) return "Slowed late";
  return null;
}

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
  const inkSoft = isLight ? "rgba(255,255,255,0.26)" : "rgba(0,0,0,0.16)";
  const pillCleanBg = isLight ? "rgba(52,199,89,0.24)" : "rgba(52,199,89,0.14)";
  const pillCleanStroke = isLight ? "rgba(52,199,89,0.65)" : "rgba(52,199,89,0.45)";
  const cleanGreen = isLight ? "#30D158" : "#248A3D";
  const accent = isLight ? "#FF1A45" : "#FF0033";

  const applyShadow = (blur = 20, offsetY = 4) => {
    ctx.shadowColor = isLight ? "rgba(0,0,0,0.52)" : "rgba(255,255,255,0.7)";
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

  // Brand squircle mark + FaultFit wordmark
  applyShadow(14, 2);
  ctx.font = `700 32px ${rounded}`;
  const brandText = BRAND.name;
  const brandW = ctx.measureText(brandText).width;
  const iconSize = 38;
  const brandGap = 14;
  const startBrandX = cx - (iconSize + brandGap + brandW) / 2;

  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.2;
  drawRoundedRect(ctx, startBrandX, 82, iconSize, iconSize, 10);
  ctx.stroke();

  ctx.beginPath();
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.moveTo(startBrandX + 6, 102);
  ctx.lineTo(startBrandX + 12, 102);
  ctx.lineTo(startBrandX + 16, 92);
  ctx.lineTo(startBrandX + 20, 111);
  ctx.lineTo(startBrandX + 24, 102);
  ctx.lineTo(startBrandX + 32, 102);
  ctx.stroke();

  clearShadow();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(startBrandX + 20, 111, 3.2, 0, Math.PI * 2);
  ctx.fill();

  applyShadow(14, 2);
  ctx.textAlign = "left";
  ctx.fillStyle = ink;
  ctx.fillText(brandText, startBrandX + iconSize + brandGap, 112);

  // Station title + performed summary (never misleading race targets)
  ctx.textAlign = "center";
  applyShadow(22, 4);
  const titleSize = station.name.length > 14 ? 70 : 88;
  ctx.font = `700 ${titleSize}px ${sans}`;
  ctx.fillText(station.name, cx, 238);

  const dateStr = formatShortDate(summary.createdAt);
  const subParts = isPenalty
    ? [
        `${summary.totalReps} ${summary.totalReps === 1 ? "rep" : "reps"}`,
        `${summary.durationSec}s`,
        dateStr,
      ]
    : [`${summary.durationSec}s set`, dateStr];
  ctx.fillStyle = inkMuted;
  ctx.font = `500 26px ${sans}`;
  ctx.fillText(subParts.filter(Boolean).join("  ·  "), cx, 286);

  // Hero stat
  applyShadow(28, 6);
  ctx.fillStyle = ink;
  if (isPenalty) {
    ctx.font = `700 216px ${rounded}`;
    ctx.fillText(`${summary.cleanReps}/${summary.totalReps}`, cx, 492);
  } else {
    ctx.font = `700 188px ${rounded}`;
    ctx.fillText(formatClock(summary.durationSec), cx, 488);
  }

  applyShadow(14, 2);
  ctx.fillStyle = inkMuted;
  ctx.font = `600 28px ${sans}`;
  ctx.fillText(isPenalty ? "Clean reps" : "Set checked", cx, 544);

  // Semantic status pill
  const pillText = isPenalty
    ? hasFlag
      ? summary.station === "wall-balls"
        ? `${summary.riskReps} ${summary.riskReps === 1 ? "rep" : "reps"} flagged`
        : `+${summary.estimatedPenaltySec}s penalty risk`
      : "Clean set"
    : summary.topIssues.length === 0
      ? "Solid form"
      : `${summary.topIssues.length} focus ${summary.topIssues.length === 1 ? "cue" : "cues"}`;

  ctx.font = `600 26px ${sans}`;
  const pillW = Math.max(240, ctx.measureText(pillText).width + 68);
  const pillH = 54;
  const pillX = cx - pillW / 2;
  const pillY = 578;

  const isWarnPill =
    (hasFlag && isPenalty) || (!isPenalty && summary.topIssues.length > 0);

  clearShadow();
  if (isWarnPill) {
    ctx.shadowColor = "rgba(255,0,51,0.35)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 27);
    ctx.fill();
  } else {
    ctx.fillStyle = pillCleanBg;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 27);
    ctx.fill();
    ctx.strokeStyle = pillCleanStroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  clearShadow();
  ctx.fillStyle = isWarnPill ? "#FFFFFF" : cleanGreen;
  ctx.fillText(pillText, cx, pillY + 36);

  // Rep-by-rep visual bar strip
  if (isPenalty && summary.reps.length > 0) {
    const stripY = 670;
    if (summary.reps.length <= 20) {
      const count = summary.reps.length;
      const gap = count > 12 ? 10 : 14;
      const barW = Math.min(54, Math.max(18, Math.floor((680 - gap * (count - 1)) / count)));
      const totalW = count * barW + (count - 1) * gap;
      const startX = cx - totalW / 2;

      applyShadow(10, 2);
      summary.reps.forEach((rep, idx) => {
        ctx.fillStyle = rep.outcome === "risk" ? accent : cleanGreen;
        drawRoundedRect(ctx, startX + idx * (barW + gap), stripY, barW, 14, 7);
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

  // Three-column metrics row
  const rowTopY = isPenalty && summary.reps.length > 0 ? 742 : 696;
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

    let thirdLabel = "Avg rep";
    let thirdVal = summary.avgTempoSec ? `${summary.avgTempoSec.toFixed(1)}s` : "—";
    if (avgDepth !== null) {
      if (summary.station === "wall-balls") {
        thirdLabel = "Avg depth";
        thirdVal = `${avgDepth}°`;
      } else if (summary.station === "sandbag-lunges") {
        thirdLabel = "Avg lean";
        thirdVal = `${avgDepth}°`;
      } else if (summary.station === "burpee-broad-jumps") {
        thirdLabel = "Avg drop";
        thirdVal = `${avgDepth}%`;
      }
    }

    stats = [
      { label: "Clean rate", value: cleanPct },
      { label: "Pace", value: rpm },
      { label: thirdLabel, value: thirdVal },
    ];
  } else {
    stats = [
      { label: "Duration", value: `${summary.durationSec}s` },
      { label: "Focus cues", value: `${summary.topIssues.length}` },
      { label: "Form", value: summary.topIssues.length === 0 ? "Solid" : "Review" },
    ];
  }

  const colW = 280;
  clearShadow();
  ctx.fillStyle = inkSoft;
  ctx.fillRect(cx - colW / 2, rowTopY + 8, 2, 74);
  ctx.fillRect(cx + colW / 2, rowTopY + 8, 2, 74);

  applyShadow(16, 3);
  stats.forEach((cell, idx) => {
    const x = cx + (idx - 1) * colW;
    ctx.fillStyle = ink;
    ctx.font = `700 54px ${rounded}`;
    ctx.fillText(cell.value, x, rowTopY + 52);

    ctx.fillStyle = inkMuted;
    ctx.font = `500 22px ${sans}`;
    ctx.fillText(cell.label, x, rowTopY + 88);
  });

  // Short insight line
  const extras: string[] = [];
  if (isPenalty && summary.avgTempoSec) {
    extras.push(`${summary.avgTempoSec.toFixed(1)}s avg rep`);
  }
  const trend = getShortTrendTag(summary);
  if (trend) extras.push(trend);

  if (extras.length > 0) {
    applyShadow(14, 2);
    ctx.fillStyle = inkMuted;
    ctx.font = `500 23px ${sans}`;
    ctx.fillText(extras.slice(0, 2).join("  ·  "), cx, rowTopY + 148);
  }

  // Footer
  const footerY = isPenalty && summary.reps.length > 0 ? 934 : 876;
  clearShadow();
  ctx.fillStyle = inkSoft;
  ctx.fillRect(cx - 160, footerY, 320, 2);

  applyShadow(14, 2);
  ctx.fillStyle = accent;
  ctx.font = `700 24px ${sans}`;
  ctx.fillText(BRAND.tagline, cx, footerY + 46);

  ctx.fillStyle = inkMuted;
  ctx.font = `500 23px ${sans}`;
  ctx.fillText(username ? `@${username}` : BRAND.host, cx, footerY + 84);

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
        await navigator.share({
          title: `${BRAND.name} Story Sticker`,
          text: BRAND.tagline,
          files: [file],
        });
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
      // User canceled share sheet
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
      // Fallback to share/download
    }
    await handleShare();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ios-press inline-flex h-9 items-center gap-1.5 rounded-full bg-[#f2f2f7] px-4 text-[13px] font-semibold text-black hover:bg-[#e5e5ea]"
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
            aria-label="Story Sticker"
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
                    Transparent PNG for your photo or video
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
                    alt={`Transparent ${BRAND.name} story sticker`}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-[13px] font-medium text-[#8e8e93]">
                    Rendering...
                  </div>
                )}
              </div>

              {/* Sliding iOS ink segmented toggle */}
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
                  className="ios-press inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-black text-[14px] font-semibold text-white disabled:opacity-50"
                >
                  {statusMsg === "Saved" ? (
                    <>
                      <Check className="h-4 w-4 text-[#34c759]" />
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
