"use client";

import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";
import { FaultFitLogo } from "./FaultLineLogo";

export function FaultLineSplash() {
  const [phase, setPhase] = useState<"visible" | "fading" | "gone">("visible");

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const fadeAt = prefersReduced ? 120 : 1050;
    const hideAt = prefersReduced ? 260 : 1450;

    const t1 = window.setTimeout(() => setPhase("fading"), fadeAt);
    const t2 = window.setTimeout(() => setPhase("gone"), hideAt);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <div
      aria-hidden={phase === "fading"}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white px-6 transition-opacity duration-400 ease-out ${
        phase === "fading" ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <div className="splash-pop flex flex-col items-center">
        <FaultFitLogo
          size={76}
          variant="dark"
          className="shadow-[0_12px_32px_rgba(0,0,0,0.16)]"
        />

        <h1 className="font-rounded mt-5 text-[32px] font-bold tracking-[-0.03em] text-black">
          {BRAND.name}
        </h1>

        <p className="mt-1 text-[13px] font-medium text-[#6e6e73]">
          {BRAND.tagline}
        </p>

        <div className="mt-8 h-[3px] w-40 overflow-hidden rounded-full bg-[#e5e5ea]">
          <div className="splash-bar h-full rounded-full bg-[#ff0033]" />
        </div>
      </div>
    </div>
  );
}
