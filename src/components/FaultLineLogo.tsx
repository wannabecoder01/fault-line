"use client";

interface FaultLineLogoProps {
  size?: number;
  variant?: "dark" | "light" | "red";
  className?: string;
}

/**
 * FaultFit pulse + ff monogram logo mark.
 * Keeps the FaultLineLogo alias so existing imports stay compatible.
 */
export function FaultFitLogo({
  size = 32,
  variant = "dark",
  className = "",
}: FaultLineLogoProps) {
  const radius = Math.round(size * 0.24);

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: "#000000",
      }}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${
        variant === "light" ? "shadow-[0_1px_4px_rgba(0,0,0,0.12)]" : ""
      } ${className}`}
      aria-hidden="true"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo-mark.png"
        alt=""
        width={size}
        height={size}
        className="h-full w-full object-cover"
        draggable={false}
      />
    </div>
  );
}

export const FaultLineLogo = FaultFitLogo;
