"use client";

interface FaultLineLogoProps {
  size?: number;
  variant?: "dark" | "light";
  className?: string;
}

/**
 * Original Fault Line pulse mark restored cleanly.
 */
export function FaultLineLogo({
  size = 32,
  variant = "dark",
  className = "",
}: FaultLineLogoProps) {
  const bg = variant === "dark" ? "#111110" : "#ffffff";
  const fg = variant === "dark" ? "#ffffff" : "#111110";
  const iconSize = Math.round(size * 0.48);

  return (
    <div
      style={{ width: size, height: size, backgroundColor: bg, color: fg }}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg ${className}`}
      aria-hidden="true"
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 13h6l2.5-5 2.5 8 2-3H21" />
      </svg>
    </div>
  );
}
