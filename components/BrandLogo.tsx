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
      <div
        className={`flex flex-col items-center justify-center rounded-2xl border border-amber-400/20 bg-[#0B1120]/95 px-6 py-4 shadow-[0_0_40px_rgba(245,158,11,0.12)] ${className}`}
      >
        <img
          src="/jct-logo.png"
          alt="JCT Operating Service — A Symbol of Quality"
          className="h-24 sm:h-28 w-auto object-contain drop-shadow-[0_4px_18px_rgba(255,204,0,0.18)]"
        />
        <span className="mt-2 text-[10px] font-bold uppercase tracking-[0.22em] text-amber-300/90">
          Jubail Corporate Trading · Financial OS
        </span>
      </div>
    );
  }

  if (variant === "print") {
    return (
      <div className={`flex items-center gap-4 ${className}`}>
        <img
          src="/jct-logo.png"
          alt="JCT Operating Service — A Symbol of Quality"
          className="h-16 w-auto object-contain rounded-lg border border-slate-300 bg-[#0B1120] p-1.5"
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
        className={`inline-flex items-center gap-2 rounded-xl border border-amber-400/30 bg-[#0B1120] px-2.5 py-1.5 shadow-sm ${className}`}
      >
        <img
          src="/jct-emblem.png"
          alt="JCT"
          className="h-6 w-6 rounded-md object-cover border border-amber-400/40 shrink-0"
        />
        <div className="leading-none">
          <span className="block font-display text-[11px] font-extrabold tracking-tight text-white">
            [OS] JCT
          </span>
          <span className="block text-[9px] font-bold uppercase tracking-[0.14em] text-amber-300">
            A Symbol of Quality
          </span>
        </div>
      </div>
    );
  }

  // Default: "header" variant
  return (
    <div className={`flex items-center gap-2.5 min-w-0 ${className}`}>
      <div className="relative h-9 w-9 sm:h-10 sm:w-10 shrink-0 overflow-hidden rounded-xl border border-amber-400/40 bg-[#0B1120] shadow-sm">
        <img
          src="/jct-emblem.png"
          alt="JCT Operating Service"
          className="h-full w-full object-cover"
        />
      </div>
      <div className="leading-tight min-w-0">
        <p className="font-display text-sm sm:text-[15px] font-extrabold tracking-tight text-jct-charcoal dark:text-white truncate">
          JCT OPERATING SERVICE
        </p>
        <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-amber-600 dark:text-amber-400 truncate">
          {subtitle || "A SYMBOL OF QUALITY"}
        </p>
      </div>
    </div>
  );
}
