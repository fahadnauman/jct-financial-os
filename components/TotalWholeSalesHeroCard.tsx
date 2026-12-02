"use client";

import React from "react";

interface TotalWholeSalesHeroCardProps {
  totalWholeSales: number;
  totalBankSales: number;
  totalCreditSales: number;
  cashSales?: number;
  subtitle?: string;
  badgeText?: string;
  rightSlot?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  compact?: boolean;
}

const fmtSar = (n: number): string =>
  (Number(n) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function TotalWholeSalesHeroCard({
  totalWholeSales,
  totalBankSales,
  totalCreditSales,
  cashSales,
  subtitle,
  badgeText = "ALL CHANNELS COMBINED",
  rightSlot,
  children,
  className = "",
  compact = false,
}: TotalWholeSalesHeroCardProps) {
  return (
    <div
      className={`w-full rounded-2xl border-2 border-[#18d4ce]/50 bg-gradient-to-r from-[#0c1816] via-[#102420] to-[#0c1816] shadow-[0_0_28px_rgba(24,212,206,0.14)] text-white ${
        compact ? "p-4" : "p-5"
      } print:bg-white print:text-black print:border print:border-black print:rounded-none print:shadow-none ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-[#18d4ce] print:text-black">
              📊 TOTAL WHOLE SALES
            </span>
            <span className="rounded-full border border-[#f5c542]/45 bg-[#f5c542]/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#f5c542] print:border-black print:bg-white print:text-black">
              {badgeText}
            </span>
          </div>
          <div className="mt-1.5 font-mono text-3xl sm:text-4xl font-black tabular-nums tracking-tight text-white print:text-black">
            SAR {fmtSar(totalWholeSales)}
          </div>
          {subtitle && (
            <p className="text-[11px] text-slate-300/80 mt-1 print:text-black">
              {subtitle}
            </p>
          )}
        </div>
        {rightSlot && <div className="shrink-0 print:hidden">{rightSlot}</div>}
      </div>

      {/* Sub-Metrics: Total Bank Sales, Total Credit Sales (+ Optional Cash Sales) */}
      <div
        className={`mt-4 grid grid-cols-1 ${
          cashSales !== undefined ? "sm:grid-cols-3" : "sm:grid-cols-2"
        } gap-3`}
      >
        {/* 1. Total Bank Sales */}
        <div className="rounded-xl border border-[#18d4ce]/40 bg-[#18d4ce]/10 px-4 py-3 print:border-black print:bg-white">
          <div className="text-[11px] font-black uppercase tracking-wider text-[#18d4ce] print:text-black">
            🏦 TOTAL BANK SALES
          </div>
          <div className="mt-1 font-mono text-xl font-black tabular-nums text-white print:text-black">
            SAR {fmtSar(totalBankSales)}
          </div>
          <div className="text-[10px] font-semibold text-cyan-200/80 mt-0.5 print:text-black">
            Direct Bank Transfers + Card / POS Swipes
          </div>
        </div>

        {/* 2. Total Credit Sales */}
        <div className="rounded-xl border border-[#f5c542]/45 bg-[#f5c542]/10 px-4 py-3 print:border-black print:bg-white">
          <div className="text-[11px] font-black uppercase tracking-wider text-[#f5c542] print:text-black">
            🧾 TOTAL CREDIT SALES
          </div>
          <div className="mt-1 font-mono text-xl font-black tabular-nums text-white print:text-black">
            SAR {fmtSar(totalCreditSales)}
          </div>
          <div className="text-[10px] font-semibold text-amber-200/80 mt-0.5 print:text-black">
            Unreceived Customer Credit Sales (Daily Tracking)
          </div>
        </div>

        {/* Optional Compact Cash Sales Pill */}
        {cashSales !== undefined && (
          <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3 print:border-black print:bg-white">
            <div className="text-[11px] font-black uppercase tracking-wider text-emerald-300 print:text-black">
              💵 CASH SALES
            </div>
            <div className="mt-1 font-mono text-xl font-black tabular-nums text-white print:text-black">
              SAR {fmtSar(cashSales)}
            </div>
            <div className="text-[10px] font-semibold text-emerald-200/80 mt-0.5 print:text-black">
              Physical Cash Collected at Counter
            </div>
          </div>
        )}
      </div>

      {children}
    </div>
  );
}
