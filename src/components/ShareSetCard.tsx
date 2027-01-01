"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Share2, X } from "lucide-react";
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
    const month = d.toLocaleString("en-US", { month: "short" }).toUpperCase();
    const year = d.getFullYear();
    return `${day} ${month} ${year}`;
  } catch {
    return "";
  }
}

function getResolvedFonts(): { sans: string; mono: string } {
  if (typeof window === "undefined") {
    return {
      sans: "system-ui, -apple-system, sans-serif",
      mono: "ui-monospace, monospace",
    };
  }
  const bodyFont = getComputedStyle(document.body).fontFamily;
  const rootStyle = getComputedStyle(document.documentElement);
  const jakarta = rootStyle.getPropertyValue("--font-plus-jakarta").trim();
  const jetbrains = rootStyle.getPropertyValue("--font-jetbrains-mono").trim();
  return {
    sans: jakarta
      ? `${jakarta}, system-ui, -apple-system, sans-serif`
      : bodyFont || "system-ui, -apple-system, sans-serif",
    mono: jetbrains
      ? `${jetbrains}, ui-monospace, monospace`
      : "ui-monospace, monospace",
  };
}

function getShortTrendTag(summary: HyroxSessionSummary): string | null {
  const drift = summary.fatigueDriftNote ?? "";
  if (drift) {
    if (/held steady|held across|solid posture/i.test(drift)) return "DEPTH STEADY";
    if (/fatigue drift.*shallower/i.test(drift)) return "SLIGHT DEPTH FADE";
    if (/fatigue drift.*leaned/i.test(drift)) return "LATE LEAN DRIFT";
    if (/fatigue drift.*drop/i.test(drift)) return "LATE DROP FADE";
  }
  const tempo = summary.tempoNote ?? "";
  if (/consistent pace/i.test(tempo)) return "EVEN PACE";
  if (/sped up/i.test(tempo)) return "NEGATIVE SPLIT";
  if (/slowed late/i.test(tempo)) return "PACE FADED LATE";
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

  // Ensure pure alpha transparency (zero background fill, Strava sticker style).
  ctx.clearRect(0, 0, W, H);

  const { sans, mono } = getResolvedFonts();
  const station = HYROX_STATION_MAP[summary.station];
  const isPenalty = station.analysisMode === "penalty_check";
  const hasFlag = summary.estimatedPenaltySec > 0 || summary.riskReps > 0;
  const isLight = theme === "light";

  const ink = isLight ? "#FFFFFF" : "#141413";
  const inkMuted = isLight ? "rgba(255,255,255,0.78)" : "rgba(20,20,19,0.68)";
  const inkSoft = isLight ? "rgba(255,255,255,0.28)" : "rgba(20,20,19,0.22)";
  const pillCleanBg = isLight ? "rgba(255,255,255,0.18)" : "rgba(20,20,19,0.08)";
  const pillCleanStroke = isLight ? "rgba(255,255,255,0.42)" : "rgba(20,20,19,0.26)";
  const accent = isLight ? "#FF2E51" : "#D20A2E";

  // Soft legibility shadow so transparent overlays stay crisp over bright or busy photos.
  const applyShadow = (blur = 20, offsetY = 4) => {
    ctx.shadowColor = isLight ? "rgba(0,0,0,0.52)" : "rgba(255,255,255,0.65)";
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

  // ── 1. Brand Pulse Mark + Wordmark ──────────────────────────────────────────
  applyShadow(14, 2);
  ctx.font = `700 30px ${sans}`;
  const brandText = "FAULT LINE";
  const brandW = ctx.measureText(brandText).width;
  const iconSize = 36;
  const brandGap = 14;
  const startBrandX = cx - (iconSize + brandGap + brandW) / 2;

  // Minimal rounded pulse mark (matches app logo geometry)
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.2;
  drawRoundedRect(ctx, startBrandX, 82, iconSize, iconSize, 9);
  ctx.stroke();

  ctx.beginPath();
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.moveTo(startBrandX + 7, 100);
  ctx.lineTo(startBrandX + 12, 100);
  ctx.lineTo(startBrandX + 16, 92);
  ctx.lineTo(startBrandX + 20, 108);
  ctx.lineTo(startBrandX + 24, 101);
  ctx.lineTo(startBrandX + 29, 101);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = ink;
  ctx.fillText(brandText, startBrandX + iconSize + brandGap, 111);

  // Station eyebrow (no misleading race target like "100 REPS"!)
  ctx.textAlign = "center";
  ctx.fillStyle = inkMuted;
  ctx.font = `600 22px ${mono}`;
  ctx.fillText(`STATION 0${station.order}  ·  HYROX`, cx, 166);

  // ── 2. Station Name + Actual Performed Summary ──────────────────────────────
  applyShadow(22, 4);
  ctx.fillStyle = ink;
  const titleSize = station.name.length > 14 ? 68 : 84;
  ctx.font = `700 ${titleSize}px ${sans}`;
  ctx.fillText(station.name, cx, 260);

  const dateStr = formatShortDate(summary.createdAt);
  const subParts = isPenalty
    ? [`${summary.totalReps} ${summary.totalReps === 1 ? "REP" : "REPS"}`, `${summary.durationSec}S`, dateStr]
    : [`${summary.durationSec}S CHECK`, summary.source.toUpperCase(), dateStr];
  ctx.fillStyle = inkMuted;
  ctx.font = `500 24px ${mono}`;
  ctx.fillText(subParts.filter(Boolean).join("  ·  "), cx, 308);

  // ── 3. Strava-Style Giant Hero Stat ─────────────────────────────────────────
  applyShadow(28, 6);
  ctx.fillStyle = ink;
  if (isPenalty) {
    ctx.font = `700 210px ${mono}`;
    ctx.fillText(`${summary.cleanReps}/${summary.totalReps}`, cx, 502);
  } else {
    ctx.font = `700 184px ${mono}`;
    ctx.fillText(formatClock(summary.durationSec), cx, 496);
  }

  applyShadow(14, 2);
  ctx.fillStyle = inkMuted;
  ctx.font = `600 27px ${mono}`;
  ctx.fillText(isPenalty ? "CLEAN REPS" : "SET CHECKED", cx, 554);

  // ── 4. Status Pill (Cherry Red strictly for flags / penalties) ──────────────
  const pillText = isPenalty
    ? hasFlag
      ? summary.station === "wall-balls"
        ? `${summary.riskReps} REP${summary.riskReps === 1 ? "" : "S"} FLAGGED`
        : `+${summary.estimatedPenaltySec}S PENALTY RISK`
      : "0S PENALTY  ·  CLEAN SET"
    : summary.topIssues.length === 0
      ? "LOCKED IN  ·  NO CUES"
      : `${summary.topIssues.length} FOCUS CUE${summary.topIssues.length === 1 ? "" : "S"}`;

  ctx.font = `600 24px ${mono}`;
  const pillW = Math.max(320, ctx.measureText(pillText).width + 68);
  const pillH = 54;
  const pillX = cx - pillW / 2;
  const pillY = 584;

  clearShadow();
  if (hasFlag && isPenalty) {
    ctx.shadowColor = "rgba(210,10,46,0.35)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 27);
    ctx.fill();
  } else if (!isPenalty && summary.topIssues.length > 0) {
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
  ctx.fillStyle =
    (hasFlag && isPenalty) || (!isPenalty && summary.topIssues.length > 0)
      ? "#FFFFFF"
      : ink;
  ctx.fillText(pillText, cx, pillY + 36);

  // ── 5. Rep-by-Rep Visual Strip (Flex-worthy Strava detail) ──────────────────
  if (isPenalty && summary.reps.length > 0) {
    const stripY = 672;
    if (summary.reps.length <= 20) {
      const count = summary.reps.length;
      const gap = count > 12 ? 10 : 14;
      const barW = Math.min(54, Math.max(18, Math.floor((680 - gap * (count - 1)) / count)));
      const barH = 14;
      const totalW = count * barW + (count - 1) * gap;
      const startX = cx - totalW / 2;

      applyShadow(10, 2);
      summary.reps.forEach((rep, idx) => {
        ctx.fillStyle = rep.outcome === "risk" ? accent : ink;
        drawRoundedRect(ctx, startX + idx * (barW + gap), stripY, barW, barH, 7);
        ctx.fill();
      });
    } else {
      const trackW = 540;
      const trackH = 14;
      const tx = cx - trackW / 2;
      const cleanFrac = summary.cleanReps / Math.max(1, summary.totalReps);
      ctx.fillStyle = accent;
      drawRoundedRect(ctx, tx, stripY, trackW, trackH, 7);
      ctx.fill();
      if (cleanFrac > 0) {
        ctx.fillStyle = ink;
        drawRoundedRect(ctx, tx, stripY, trackW * cleanFrac, trackH, 7);
        ctx.fill();
      }
    }
  }

  // ── 6. Three-Column Athlete Metrics Row ─────────────────────────────────────
  const rowTopY = isPenalty && summary.reps.length > 0 ? 740 : 696;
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

    let thirdLabel = "AVG REP";
    let thirdVal = summary.avgTempoSec ? `${summary.avgTempoSec.toFixed(1)}s` : "—";
    if (avgDepth !== null) {
      if (summary.station === "wall-balls") {
        thirdLabel = "AVG DEPTH";
        thirdVal = `${avgDepth}°`;
      } else if (summary.station === "sandbag-lunges") {
        thirdLabel = "AVG LEAN";
        thirdVal = `${avgDepth}°`;
      } else if (summary.station === "burpee-broad-jumps") {
        thirdLabel = "AVG DROP";
        thirdVal = `${avgDepth}%`;
      }
    }

    stats = [
      { label: "CLEAN RATE", value: cleanPct },
      { label: "PACE", value: rpm },
      { label: thirdLabel, value: thirdVal },
    ];
  } else {
    stats = [
      { label: "DURATION", value: `${summary.durationSec}s` },
      {
        label: "FOCUS CUES",
        value: `${summary.topIssues.length}`,
      },
      {
        label: "FORM",
        value: summary.topIssues.length === 0 ? "SOLID" : "REVIEW",
      },
    ];
  }

  const colW = 280;
  clearShadow();
  // Subtle vertical hairline dividers between columns
  ctx.fillStyle = inkSoft;
  ctx.fillRect(cx - colW / 2, rowTopY + 8, 2, 74);
  ctx.fillRect(cx + colW / 2, rowTopY + 8, 2, 74);

  applyShadow(16, 3);
  stats.forEach((cell, idx) => {
    const x = cx + (idx - 1) * colW;
    ctx.fillStyle = ink;
    ctx.font = `700 50px ${mono}`;
    ctx.fillText(cell.value, x, rowTopY + 52);

    ctx.fillStyle = inkMuted;
    ctx.font = `600 19px ${mono}`;
    ctx.fillText(cell.label, x, rowTopY + 86);
  });

  // ── 7. Secondary Insight Line ───────────────────────────────────────────────
  const extras: string[] = [];
  if (isPenalty && summary.avgTempoSec) {
    extras.push(`${summary.avgTempoSec.toFixed(1)}s AVG REP`);
  }
  const trend = getShortTrendTag(summary);
  if (trend) extras.push(trend);

  if (extras.length > 0) {
    applyShadow(14, 2);
    ctx.fillStyle = inkMuted;
    ctx.font = `600 21px ${mono}`;
    ctx.fillText(extras.slice(0, 2).join("  ·  "), cx, rowTopY + 146);
  }

  // ── 8. Clean Footer Signature ───────────────────────────────────────────────
  const footerDividerY = isPenalty && summary.reps.length > 0 ? 926 : 866;
  clearShadow();
  ctx.fillStyle = inkSoft;
  ctx.fillRect(cx - 180, footerDividerY, 360, 2);

  applyShadow(14, 2);
  ctx.fillStyle = accent;
  ctx.font = `700 23px ${mono}`;
  ctx.fillText("1% BETTER EVERYDAY", cx, footerDividerY + 48);

  ctx.fillStyle = inkMuted;
  ctx.font = `500 22px ${mono}`;
  ctx.fillText(
    username ? `@${username}` : "fault-line-gamma.vercel.app",
    cx,
    footerDividerY + 88,
  );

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

  const fileName = `fault-line-${summary.station}-${summary.cleanReps}of${summary.totalReps}-${theme}.png`;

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
          title: "Fault Line Story Sticker",
          text: "1% better everyday.",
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
      // User canceled share sheet — ignore silently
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
      // Fall back to share/download when clipboard PNG isn't supported
    }
    await handleShare();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
      >
        <Share2 className="h-3.5 w-3.5" />
        Share sticker
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Story Sticker Preview"
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full max-w-[340px] rounded-xl border border-[#e6e4de] bg-white p-3.5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-[#f0efe9] pb-2.5">
                <div>
                  <h3 className="text-sm font-semibold text-[#141413]">
                    Story Sticker
                  </h3>
                  <p className="text-[11px] text-[#686762]">
                    Transparent PNG · drop over your Story photo
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close sticker preview"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#686762] transition hover:bg-[#f1f0ec] hover:text-[#141413]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Live Transparency Preview Backdrop */}
              <div
                className="relative mx-auto mt-3 aspect-square max-h-[48vh] w-full overflow-hidden rounded-lg border border-[#e6e4de]"
                style={{
                  backgroundColor: theme === "light" ? "#262624" : "#eceae3",
                  backgroundImage:
                    theme === "light"
                      ? "linear-gradient(45deg, #1b1b19 25%, transparent 25%), linear-gradient(-45deg, #1b1b19 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b1b19 75%), linear-gradient(-45deg, transparent 75%, #1b1b19 75%)"
                      : "linear-gradient(45deg, #dfddd6 25%, transparent 25%), linear-gradient(-45deg, #dfddd6 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #dfddd6 75%), linear-gradient(-45deg, transparent 75%, #dfddd6 75%)",
                  backgroundSize: "24px 24px",
                  backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0",
                }}
              >
                {previewUrl && !busy ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt="Transparent Fault Line story sticker preview"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center font-mono text-xs text-[#8d8c86]">
                    Rendering sticker...
                  </div>
                )}
              </div>

              {/* Ink Toggle */}
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#686762]">
                  Ink color
                </span>
                <div className="flex items-center gap-1 rounded-md border border-[#e6e4de] bg-[#fafaf8] p-0.5">
                  <button
                    type="button"
                    onClick={() => setTheme("light")}
                    className={`rounded px-3 py-1 text-[11px] font-medium transition ${
                      theme === "light"
                        ? "bg-[#141413] text-white"
                        : "text-[#686762] hover:text-[#141413]"
                    }`}
                  >
                    White
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme("dark")}
                    className={`rounded px-3 py-1 text-[11px] font-medium transition ${
                      theme === "dark"
                        ? "bg-[#141413] text-white"
                        : "text-[#686762] hover:text-[#141413]"
                    }`}
                  >
                    Dark
                  </button>
                </div>
              </div>

              {/* Share & Copy Actions */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={busy}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] transition hover:border-[#141413] disabled:opacity-60"
                >
                  {statusMsg === "Copied" ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy PNG
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  disabled={busy}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#141413] px-3 text-xs font-medium text-white transition hover:bg-[#2a2a28] disabled:opacity-60"
                >
                  {statusMsg === "Saved" ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Saved
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5" />
                      Share / Save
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
