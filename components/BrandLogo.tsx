"use client";

import React from "react";

export type BrandLogoVariant = "login" | "header" | "print" | "compact";

export function BrandLogo({
  variant = "header",
  className = "",
  subtitle,
}: {
  variant?: BrandLogoVariant;
  className?: string;
  subtitle?: string;
}) {
  if (variant === "login") {
    return (
      <div className={`flex flex-col items-center justify-center text-center ${className}`}>
        <img
          src="/jct-3d-logo.png"
          alt="JCT Operating Service — A Symbol of Quality"
          style={{
            maskImage: "radial-gradient(circle, black 62%, transparent 96%)",
            WebkitMaskImage: "radial-gradient(circle, black 62%, transparent 96%)",
          }}
          className="h-28 sm:h-32 w-auto object-contain drop-shadow-[0_14px_28px_rgba(0,0,0,0.85)] select-none"
        />
        <p className="mt-3 text-xs font-semibold tracking-[0.28em] text-amber-400/95 uppercase">
          JCT OPERATING SERVICE
        </p>
        <p className="mt-1 text-[10px] font-medium tracking-[0.34em] text-teal-300/70 uppercase">
          A SYMBOL OF QUALITY
        </p>
      </div>
    );
  }

  if (variant === "print") {
    return (
      <div className={`flex items-center gap-4 ${className}`}>
        <img
          src="/jct-3d-logo.png"
          alt="JCT Operating Service — A Symbol of Quality"
          className="h-16 w-auto object-contain rounded-lg bg-[#041216] p-1.5 border border-slate-300"
        />
        <div className="leading-tight">
          <p className="text-base font-black tracking-tight text-black uppercase">
            JCT OPERATING SERVICE
          </p>
          <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-amber-700">
            A SYMBOL OF QUALITY
          </p>
          <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
            Jubail Corporate Trading Est.
          </p>
        </div>
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <div
        className={`inline-flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-[#041216]/85 backdrop-blur-md px-2.5 py-1.5 shadow-[0_0_16px_rgba(16,185,129,0.2)] ${className}`}
      >
        <img
          src="/jct-3d-logo.png"
          alt="JCT"
          className="h-6 w-8 object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]"
        />
        <div className="leading-none">
          <span className="block font-display text-[11px] font-extrabold tracking-tight text-white whitespace-nowrap">
            JCT OPERATING SERVICE
          </span>
          <span className="block text-[9px] font-bold uppercase tracking-[0.14em] text-amber-300 whitespace-nowrap">
            A Symbol of Quality
          </span>
        </div>
      </div>
    );
  }

  // Default: "header" variant — full "JCT OPERATING SERVICE" title with zero truncation
  return (
    <div className={`flex items-center gap-2.5 shrink-0 ${className}`}>
      <div className="relative flex h-10 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-emerald-400/25 bg-[#041216]/90 p-1 shadow-[0_0_18px_rgba(16,185,129,0.25)]">
        <img
          src="/jct-3d-logo.png"
          alt="JCT Operating Service"
          className="h-full w-full object-contain drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]"
        />
      </div>
      <div className="leading-tight shrink-0">
        <p className="font-display text-xs sm:text-[13.5px] font-extrabold tracking-tight text-jct-charcoal dark:text-white whitespace-nowrap">
          JCT OPERATING SERVICE
        </p>
        <p className="text-[9.5px] font-extrabold uppercase tracking-[0.16em] text-amber-600 dark:text-amber-400 whitespace-nowrap">
          {subtitle || "A SYMBOL OF QUALITY"}
        </p>
      </div>
    </div>
  );
}
