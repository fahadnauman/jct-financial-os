/**
 * Shared Staff Loan & Advance balance and chronological timeline helpers.
 * Used across Daily Hub (Step 3 Loan In / Step 4 Loan Out), Express Quick-Log,
 * and Owner Staff Profiles.
 */

export interface StaffLoanLogLike {
  id: string;
  type: string;
  amount: number;
  deductionAmount?: number | null;
  netAmount?: number | null;
  date: string;
  branch: string;
  note?: string | null;
  source?: string;
  paymentMode?: string | null;
  createdAt?: string;
}

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export function stripTxnTag(note?: string | null): string {
  if (!note) return "";
  return note.replace(/\s*\[txn:[^\]]+\]\s*/g, " ").trim();
}

export function computeStaffAdvanceBalance(logs: StaffLoanLogLike[] = []): {
  totalLoanOut: number;
  totalLoanIn: number;
  netAdvanceBalance: number;
} {
  let totalLoanOut = 0;
  let totalLoanIn = 0;

  for (const l of logs) {
    if (!l) continue;
    const t = String(l.type || "").toUpperCase();
    const amt = Number(l.amount) || 0;
    const ded = Number(l.deductionAmount) || 0;

    if (t === "LOAN_OUT" || t === "STAFF_LOAN") {
      totalLoanOut += amt;
    } else if (t === "LOAN_IN") {
      totalLoanIn += amt;
    } else if (
      t === "DEDUCTION" &&
      (l.note?.toLowerCase().includes("loan") || l.note?.toLowerCase().includes("recovery"))
    ) {
      totalLoanIn += ded > 0 ? ded : amt;
    } else if (ded > 0) {
      totalLoanIn += ded;
    }
  }

  return {
    totalLoanOut: r2(totalLoanOut),
    totalLoanIn: r2(totalLoanIn),
    netAdvanceBalance: Math.max(0, r2(totalLoanOut - totalLoanIn)),
  };
}

export interface StaffLoanTimelineItem {
  id: string;
  kind: "LOAN_OUT" | "LOAN_IN";
  amount: number;
  runningBalance: number;
  date: string;
  branch: string;
  paymentMode: string;
  source: string;
  note: string;
  createdAt?: string;
}

export function buildStaffLoanTimeline(logs: StaffLoanLogLike[] = []): StaffLoanTimelineItem[] {
  const relevant = logs.filter((l) => {
    const t = String(l.type || "").toUpperCase();
    const ded = Number(l.deductionAmount) || 0;
    return (
      t === "LOAN_OUT" ||
      t === "STAFF_LOAN" ||
      t === "LOAN_IN" ||
      (t === "DEDUCTION" &&
        (l.note?.toLowerCase().includes("loan") || l.note?.toLowerCase().includes("recovery"))) ||
      ded > 0
    );
  });

  const sorted = [...relevant].sort((a, b) => {
    const dCmp = String(a.date || "").localeCompare(String(b.date || ""));
    if (dCmp !== 0) return dCmp;
    return String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
  });

  let running = 0;
  return sorted.map((l) => {
    const t = String(l.type || "").toUpperCase();
    const isOut = t === "LOAN_OUT" || t === "STAFF_LOAN";
    const amt = isOut
      ? Number(l.amount) || 0
      : t === "LOAN_IN"
      ? Number(l.amount) || 0
      : Number(l.deductionAmount) || Number(l.amount) || 0;

    if (isOut) {
      running = r2(running + amt);
    } else {
      running = Math.max(0, r2(running - amt));
    }

    return {
      id: l.id,
      kind: isOut ? "LOAN_OUT" : "LOAN_IN",
      amount: r2(amt),
      runningBalance: running,
      date: l.date,
      branch: l.branch,
      paymentMode: l.paymentMode || (l.source === "BANK_TRANSFER" ? "BANK_TRANSFER" : "CASH"),
      source: l.source || "REGISTER_DRAWER",
      note: stripTxnTag(l.note),
      createdAt: l.createdAt,
    };
  });
}
