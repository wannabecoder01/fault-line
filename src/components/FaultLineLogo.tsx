"use client";

interface FaultLineLogoProps {
  size?: number;
  variant?: "dark" | "light" | "red";
  className?: string;
}

/**
 * FaultFit squircle pulse mark inspired by Apple app icon geometry.
 * Keeps the FaultLineLogo alias so existing imports stay compatible.
 */
export function FaultFitLogo({
  size = 32,
  variant = "dark",
  className = "",
}: FaultLineLogoProps) {
  const bg =
    variant === "red"
      ? "linear-gradient(155deg, #ff1a45 0%, #d9002b 100%)"
      : variant === "light"
        ? "#ffffff"
        : "linear-gradient(155deg, #222224 0%, #070708 100%)";
  const fg = variant === "light" ? "#000000" : "#ffffff";
  const accent = variant === "red" ? "#ffffff" : "#ff0033";
  const iconSize = Math.round(size * 0.56);
  const radius = Math.round(size * 0.24);

  return (
    <div
      style={{
        width: size,
        height: size,
        background: bg,
        color: fg,
        borderRadius: radius,
      }}
      className={`inline-flex shrink-0 items-center justify-center ${
        variant === "light" ? "shadow-[0_1px_4px_rgba(0,0,0,0.08)]" : ""
      } ${className}`}
      aria-hidden="true"
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M2.5 13h5l2.5-6 3 10.5 2.5-5.5 2 1h4"
          stroke="currentColor"
          strokeWidth="2.35"
        />
        <circle cx="13" cy="17.5" r="1.45" fill={accent} />
      </svg>
    </div>
  );
}

export const FaultLineLogo = FaultFitLogo;
