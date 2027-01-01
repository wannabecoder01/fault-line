"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { HYROX_STATION_MAP } from "@/lib/hyrox-rules";
import type { HyroxSessionSummary } from "@/lib/pose-analyzers";

interface ShareSetCardProps {
  summary: HyroxSessionSummary;
  username?: string | null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function buildShareCardBlob(
  summary: HyroxSessionSummary,
  username?: string | null,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    const W = 1080;
    const H = 1350;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      resolve(null);
      return;
    }

    const station = HYROX_STATION_MAP[summary.station];
    const isPenalty = station.analysisMode === "penalty_check";

    // Base warm stone canvas
    ctx.fillStyle = "#f7f7f4";
    ctx.fillRect(0, 0, W, H);

    // Subtle crisp white card inset
    ctx.fillStyle = "#ffffff";
    drawRoundedRect(ctx, 72, 72, W - 144, H - 144, 42);
    ctx.fill();
    ctx.strokeStyle = "#e6e4de";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Header pulse logo mark
    ctx.fillStyle = "#141413";
    drawRoundedRect(ctx, 132, 136, 76, 76, 18);
    ctx.fill();
    ctx.strokeStyle = "#f7f7f4";
    ctx.lineWidth = 6.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(148, 177);
    ctx.lineTo(160, 177);
    ctx.lineTo(166, 160);
    ctx.lineTo(174, 190);
    ctx.lineTo(180, 179);
    ctx.lineTo(192, 179);
    ctx.stroke();

    ctx.fillStyle = "#141413";
    ctx.font = "600 38px system-ui, -apple-system, sans-serif";
    ctx.fillText("Fault Line", 230, 186);

    ctx.fillStyle = "#686762";
    ctx.font = "500 22px ui-monospace, monospace";
    ctx.fillText(`0${station.order} · HYROX PREP`, W - 360, 183);

    // Hairline divider
    ctx.fillStyle = "#eceae3";
    ctx.fillRect(132, 260, W - 264, 2);

    // Station Title
    ctx.fillStyle = "#141413";
    ctx.font = "700 72px system-ui, -apple-system, sans-serif";
    ctx.fillText(station.name, 132, 382);

    ctx.fillStyle = "#686762";
    ctx.font = "500 28px ui-monospace, monospace";
    ctx.fillText(
      `${station.distanceOrReps.toUpperCase()} · ${summary.durationSec}S SET`,
      132,
      432,
    );

    // Hero Stat Block
    const hasPenalty = summary.estimatedPenaltySec > 0 || summary.riskReps > 0;
    const heroNum = isPenalty
      ? `${summary.cleanReps}/${summary.totalReps}`
      : `${summary.durationSec}s`;
    const heroLabel = isPenalty ? "CLEAN REPS" : "PRACTICE CHECKED";

    ctx.fillStyle = "#fafaf8";
    drawRoundedRect(ctx, 132, 500, W - 264, 340, 28);
    ctx.fill();
    ctx.strokeStyle = "#e6e4de";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#141413";
    ctx.font = "700 148px ui-monospace, monospace";
    ctx.fillText(heroNum, 180, 680);

    ctx.fillStyle = "#686762";
    ctx.font = "600 28px ui-monospace, monospace";
    ctx.fillText(heroLabel, 184, 742);

    // Penalty / Clean status pill
    const pillText = isPenalty
      ? hasPenalty
        ? summary.station === "wall-balls"
          ? `${summary.riskReps} REP CHECK`
          : `+${summary.estimatedPenaltySec}S PENALTY RISK`
        : "0S PENALTY · CLEAN SET"
      : summary.topIssues.length === 0
        ? "SOLID EFFICIENCY"
        : `${summary.topIssues.length} FOCUS CUE${summary.topIssues.length === 1 ? "" : "S"}`;

    ctx.font = "600 26px ui-monospace, monospace";
    const pillW = Math.max(300, ctx.measureText(pillText).width + 64);
    ctx.fillStyle = hasPenalty && isPenalty ? "#D20A2E" : "#141413";
    drawRoundedRect(ctx, 180, 768, pillW, 52, 12);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(pillText, 212, 803);

    // Secondary Metrics row (Tempo + Drift / Date)
    const cleanPct =
      isPenalty && summary.totalReps > 0
        ? `${Math.round((summary.cleanReps / summary.totalReps) * 100)}%`
        : "✓";
    const tempoText = summary.avgTempoSec ? `${summary.avgTempoSec.toFixed(1)}s/rep` : "—";

    const cells = [
      { label: "CLEAN RATE", value: cleanPct },
      { label: "AVG TEMPO", value: tempoText },
      { label: "DATE", value: new Date(summary.createdAt).toLocaleDateString() },
    ];
    cells.forEach((cell, idx) => {
      const cx = 132 + idx * 280;
      ctx.fillStyle = "#686762";
      ctx.font = "500 22px ui-monospace, monospace";
      ctx.fillText(cell.label, cx, 945);
      ctx.fillStyle = "#141413";
      ctx.font = "600 40px ui-monospace, monospace";
      ctx.fillText(cell.value, cx, 998);
    });

    if (summary.fatigueDriftNote) {
      ctx.fillStyle = "#686762";
      ctx.font = "500 26px system-ui, -apple-system, sans-serif";
      const note = summary.fatigueDriftNote.slice(0, 68);
      ctx.fillText(note, 132, 1085);
    }

    // Bottom tagline & handle
    ctx.fillStyle = "#eceae3";
    ctx.fillRect(132, 1140, W - 264, 2);

    ctx.fillStyle = "#D20A2E";
    ctx.font = "600 28px ui-monospace, monospace";
    ctx.fillText("1% BETTER EVERYDAY", 132, 1212);

    ctx.fillStyle = "#686762";
    ctx.font = "500 26px ui-monospace, monospace";
    const rightTag = username ? `@${username}` : "fault-line-gamma.vercel.app";
    const rtWidth = ctx.measureText(rightTag).width;
    ctx.fillText(rightTag, W - 132 - rtWidth, 1212);

    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

export function ShareSetCard({ summary, username }: ShareSetCardProps) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const handleShare = async () => {
    setBusy(true);
    try {
      const blob = await buildShareCardBlob(summary, username);
      if (!blob) return;
      const fileName = `fault-line-${summary.station}-${summary.cleanReps}of${summary.totalReps}.png`;
      const file = new File([blob], fileName, { type: "image/png" });

      if (
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: "Fault Line Set Summary",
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
      setDone(true);
      setTimeout(() => setDone(false), 2200);
    } catch {
      // User canceled share sheet — silently ignore
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      disabled={busy}
      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] transition hover:border-[#141413] disabled:opacity-60"
    >
      {done ? (
        <>
          <Check className="h-3.5 w-3.5 text-[#141413]" />
          Saved
        </>
      ) : (
        <>
          <Share2 className="h-3.5 w-3.5" />
          {busy ? "Creating..." : "Share card"}
        </>
      )}
    </button>
  );
}
