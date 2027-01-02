"use client";

import type { CSSProperties } from "react";

interface ActivityRingProps {
  /** Percentage from 0 to 100 */
  percent: number;
  size?: number;
  strokeWidth?: number;
  /** Ring color (Apple Fitness green for clean, YouTube red for flagged) */
  color?: string;
  trackColor?: string;
  label?: string;
  sublabel?: string;
  dark?: boolean;
}

/**
 * Apple Fitness-inspired animated radial completion ring.
 */
export function ActivityRing({
  percent,
  size = 96,
  strokeWidth = 10,
  color = "#34c759",
  trackColor,
  label,
  sublabel,
  dark = false,
}: ActivityRingProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - clamped / 100);
  const track =
    trackColor ?? (dark ? "rgba(255,255,255,0.12)" : "rgba(60,60,67,0.1)");

  const style = {
    "--ring-circumference": `${circumference}`,
    "--ring-offset": `${offset}`,
  } as CSSProperties;

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={track}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={style}
          className="ring-animate"
        />
      </svg>
      {(label || sublabel) && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {label && (
            <span
              className={`font-rounded font-bold leading-none tabular-nums ${
                size >= 110 ? "text-[26px]" : size >= 84 ? "text-[20px]" : "text-[14px]"
              } ${dark ? "text-white" : "text-black"}`}
            >
              {label}
            </span>
          )}
          {sublabel && (
            <span
              className={`mt-0.5 text-[10px] font-medium ${
                dark ? "text-white/60" : "text-[#6e6e73]"
              }`}
            >
              {sublabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
