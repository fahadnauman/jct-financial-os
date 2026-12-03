/**
 * JCT Pocket ⇄ Desktop Register bridge, backed by Neon PostgreSQL via /api/pocket.
 *
 * Phone (/owner-pocket) POSTs transactions; every client polls GET /api/pocket so the
 * desktop register and the phone feed stay in sync across devices.
 */

import { useCallback, useEffect, useState } from "react";
import { saudiTodayIso } from "./saudi-time";

export type BranchId =
  | "JCT_HARDWARE_JOTUN"
  | "HEMPEL"
  | "DAMMAM_JOTUN"
  | "SIGMA"
  | "JCT_HQ"
  | "HARDWARE_HQ"
  | "HEMPEL_JUBAIL"
  | "JOTUN_DAMMAM"
  | "SIGMA_JUBAIL";
export type PocketType =
  | "EXPENSE"
  | "ADVANCE"
  | "CREDIT_COLLECTION"
  | "PURCHASE"
  | "SUPPLIER_ADVANCE"
  | "CUSTOMER_ADVANCE"
  | "POS_SALE"
  | "SALES_BILL"
  | "SALES_RETURN";
export type PaymentSource = "DRAWER_CASH" | "OWNER_POCKET" | "BANK_TRANSFER" | "SUPPLIER_CREDIT" | "CARD";

export const POCKET_BRANCHES: { id: BranchId; short: string; full: string }[] = [
  { id: "JCT_HARDWARE_JOTUN", short: "JCT", full: "JCT Hardware + Jotun" },
  { id: "HEMPEL", short: "Hempel", full: "Hempel" },
  { id: "DAMMAM_JOTUN", short: "Dammam", full: "Dammam Jotun" },
  { id: "SIGMA", short: "Sigma", full: "Sigma" },
];

/** Row shape returned by /api/pocket (mirrors the PocketTransaction model). */
export interface PocketTransaction {
  id: string;
  clientTxnId?: string | null;
  branch: BranchId;
  type: PocketType;
  amount: number;
  originalAmount?: number | null;
  isReturned?: boolean;
  /** EXPENSE: category · ADVANCE: purpose · CREDIT_COLLECTION: invoice/reference */
  category: string | null;
  /** ADVANCE: staff name · CREDIT_COLLECTION: customer name */
  recipientName: string | null;
  paymentSource: PaymentSource;
  paymentMode?: string | null;
  terminal?: string | null;
  cardNetwork?: string | null;
  isManualPos?: boolean;
  supplierInvoiceNum?: string | null;
  hasBill?: boolean;
  billFileName?: string | null;
  receiptUrl?: string | null;
  billPdfUrl?: string | null;
  followUpDate?: string | null;
  followUpStatus?: string | null;
  note: string | null;
  date: string;
  createdAt: string;
}

export type NewPocketTransaction = Omit<PocketTransaction, "id" | "createdAt">;

export const POCKET_CUSTOMERS_KEY = "jct_credit_customers";
export const POCKET_POLL_MS = 30000;

export const pocketTag = (type: PocketType): string =>
  type === "CREDIT_COLLECTION"
    ? "⚡ Collected by Owner (On-Road)"
    : type === "POS_SALE"
    ? "⚡ Manual POS (Owner Pocket)"
    : type === "SALES_BILL"
    ? "⚡ Sales Bill (Express)"
    : type === "SALES_RETURN"
    ? "↩ Sales Return (Audit)"
    : type === "PURCHASE"
    ? "⚡ Logged by Owner (Purchase)"
    : type === "SUPPLIER_ADVANCE"
    ? "⚡ Logged by Owner (Supplier Advance)"
    : type === "CUSTOMER_ADVANCE"
    ? "⚡ Logged by Owner (Customer Advance)"
    : "⚡ Logged by Owner (Mobile)";

/** Today's date (YYYY-MM-DD) in Saudi time (Asia/Riyadh), regardless of device timezone. */
export const todayIso = (): string => saudiTodayIso();

export async function postPocketTransaction(tx: NewPocketTransaction): Promise<PocketTransaction> {
  const clientTxnId = tx.clientTxnId || (typeof crypto !== "undefined" ? crypto.randomUUID() : undefined);
  const res = await fetch("/api/pocket", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-user-is-owner": "true",
      "x-user-role": "OWNER",
      "x-branch-id": tx.branch,
    },
    body: JSON.stringify({ ...tx, clientTxnId }),
  });
  if (!res.ok) throw new Error("Could not save to the database");
  const json = (await res.json()) as { transaction: PocketTransaction };
  return json.transaction;
}

export async function fetchPocketTransactions(
  branch: BranchId | "ALL",
  date: string
): Promise<PocketTransaction[]> {
  const res = await fetch(`/api/pocket?branch=${branch}&date=${date}`, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load transactions");
  const json = (await res.json()) as { transactions: PocketTransaction[] };
  return json.transactions;
}

/** Polls Neon so every device sees new entries within a few seconds. */
export function usePocketTransactions(branch: BranchId | "ALL", enabled = true, date?: string) {
  const [transactions, setTransactions] = useState<PocketTransaction[]>([]);
  const [error, setError] = useState(false);

  const effectiveDate = date || todayIso();

  const refresh = useCallback(async () => {
    try {
      const rows = await fetchPocketTransactions(branch, effectiveDate);
      setTransactions(rows);
      setError(false);
    } catch {
      setError(true);
    }
  }, [branch, effectiveDate]);

  useEffect(() => {
    if (!enabled) return;
    let lastActivityMs = Date.now();
    const markActive = () => {
      lastActivityMs = Date.now();
    };
    window.addEventListener("mousemove", markActive, { passive: true });
    window.addEventListener("pointerdown", markActive, { passive: true });
    window.addEventListener("keydown", markActive, { passive: true });
    window.addEventListener("touchstart", markActive, { passive: true });

    const first = window.setTimeout(refresh, 0);
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (Date.now() - lastActivityMs > 240_000) return;
      void refresh();
    }, POCKET_POLL_MS);
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        lastActivityMs = Date.now();
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("mousemove", markActive);
      window.removeEventListener("pointerdown", markActive);
      window.removeEventListener("keydown", markActive);
      window.removeEventListener("touchstart", markActive);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh, enabled]);

  return { transactions, error, refresh };
}
