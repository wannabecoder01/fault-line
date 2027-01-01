"use client";

import { useEffect, useState } from "react";
import { FaultLineLogo } from "./FaultLineLogo";

export function FaultLineSplash() {
  const [phase, setPhase] = useState<"visible" | "fading" | "gone">("visible");

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const fadeAt = prefersReduced ? 120 : 1050;
    const hideAt = prefersReduced ? 260 : 1500;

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
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#f7f7f4] px-6 transition-opacity duration-500 ease-out ${
        phase === "fading" ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      <div className="splash-pop flex flex-col items-center">
        <FaultLineLogo size={64} variant="dark" className="rounded-xl shadow-xs" />

        <h1 className="mt-5 text-3xl font-semibold tracking-tight text-[#141413] sm:text-4xl">
          Fault Line
        </h1>

        <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.26em] text-[#686762]">
          1% better everyday
        </p>

        <div className="mt-8 h-[2px] w-44 overflow-hidden rounded-full bg-[#e6e4de]">
          <div className="splash-bar h-full bg-[#D20A2E]" />
        </div>
      </div>
    </div>
  );
}
