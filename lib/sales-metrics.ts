/**
 * Deterministic shared sales breakdown helper used across Daily Hub,
 * Final Audit (Step 5), Audit Library, Archive API, and Business Analytics.
 *
 * Formulas:
 * - totalBankSales = bankTransferSales + cardPosSales (SAB, Al Rajhi, SNB, mada, Visa, Mastercard, split bank portions)
 * - totalCreditSales = uncollected Credit / Pay-Later customer sales for that day (excluding prior-day credit collections)
 * - totalWholeSales (TOTAL SALES) = round2(cashSales + totalBankSales - salesReturns)  [excludes Credit Sales]
 */

export interface WholeSalesBreakdown {
  cashSales: number;
  totalBankSales: number;
  totalCreditSales: number;
  salesReturns: number;
  totalWholeSales: number;
}

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

function parseDataJson(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === "object") return raw as Record<string, unknown>;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function computeWholeSalesBreakdown(dayData: Record<string, unknown> | null | undefined): WholeSalesBreakdown {
  if (!dayData || typeof dayData !== "object") {
    return {
      cashSales: 0,
      totalBankSales: 0,
      totalCreditSales: 0,
      salesReturns: 0,
      totalWholeSales: 0,
    };
  }

  const parsedJson = parseDataJson(dayData.dataJson);
  const erpInvoices = Array.isArray(dayData.erpInvoices)
    ? (dayData.erpInvoices as Array<Record<string, unknown>>)
    : Array.isArray(parsedJson?.erpInvoices)
    ? (parsedJson.erpInvoices as Array<Record<string, unknown>>)
    : [];

  const preLoggedEntries = Array.isArray(dayData.preLoggedEntries)
    ? (dayData.preLoggedEntries as Array<Record<string, unknown>>)
    : Array.isArray(parsedJson?.preLoggedEntries)
    ? (parsedJson.preLoggedEntries as Array<Record<string, unknown>>)
    : [];

  const preLoggedBankEntries = Array.isArray(dayData.preLoggedBankEntries)
    ? (dayData.preLoggedBankEntries as Array<Record<string, unknown>>)
    : Array.isArray(parsedJson?.preLoggedBankEntries)
    ? (parsedJson.preLoggedBankEntries as Array<Record<string, unknown>>)
    : [];

  let invCash = 0;
  let invBank = 0;
  let invCredit = 0;

  for (const inv of erpInvoices) {
    if (!inv || inv.isReturned) continue;
    const amt = Number(inv.amount) || 0;
    const mode = String(inv.paymentMode || "").toUpperCase();
    if (mode === "SPLIT") {
      invCash += Number(inv.splitCashAmount) || 0;
      invBank += Number(inv.splitBankAmount) || 0;
    } else if (mode === "CREDIT_SALE" || mode === "CREDIT") {
      invCredit += amt;
    } else if (
      mode === "POS_SWIPE" ||
      mode === "CARD" ||
      mode === "BANK_TRANSFER" ||
      mode === "BANK" ||
      mode === "SAB" ||
      mode === "SNB" ||
      mode === "AL_RAJHI"
    ) {
      invBank += amt;
    } else {
      invCash += amt;
    }
  }

  // Only count new credit sales entries (CREDIT_SALE / CREDIT_INV), never prior-day credit collections (CREDIT_RECD)
  const entryCredit = preLoggedEntries
    .filter((e) => {
      if (!e || e.isReturned) return false;
      const t = String(e.type || "").toUpperCase();
      return t === "CREDIT_SALE" || t === "CREDIT_INV";
    })
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const bankEntryTotal = preLoggedBankEntries
    .filter((e) => e && !e.isReturned)
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const explicitBankTransfer = Number(dayData.bankTransferSales);
  const explicitCardPos = Number(dayData.cardPosSales);
  const hasSplitBankInputs =
    Number.isFinite(explicitBankTransfer) || Number.isFinite(explicitCardPos);

  const bankReturnOffsetsFromEntries = preLoggedEntries
    .filter((e) => {
      if (!e || e.isReturned || String(e.type || "").toUpperCase() !== "EXPENSE") return false;
      const pm = String(e.paymentMode || "CASH").toUpperCase();
      const isBankMode = pm === "CARD" || pm === "POS_SWIPE" || pm === "BANK_TRANSFER" || pm === "BANK";
      if (!isBankMode) return false;
      const cat = String(e.expenseCategory || "").toLowerCase();
      const title = String(e.title || "").toLowerCase();
      const reason = String(e.overrideReason || "").toUpperCase();
      return (
        cat.includes("sales return") ||
        title.includes("sales return") ||
        reason === "PRIOR_ADVANCE" ||
        cat.includes("prior advance") ||
        title.includes("prior customer advance")
      );
    })
    .reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const totalBankSales = r2(
    Math.max(
      0,
      dayData.totalBankSales !== undefined && dayData.totalBankSales !== null
        ? Number(dayData.totalBankSales) || 0
        : hasSplitBankInputs
        ? (Number.isFinite(explicitBankTransfer) ? explicitBankTransfer : 0) +
          (Number.isFinite(explicitCardPos) ? explicitCardPos : 0) -
          bankReturnOffsetsFromEntries
        : dayData.bankSwipes !== undefined && dayData.bankSwipes !== null
        ? Math.max(0, Number(dayData.bankSwipes) || 0)
        : invBank > 0 || bankEntryTotal > 0
        ? r2(invBank + bankEntryTotal - bankReturnOffsetsFromEntries)
        : Number(parsedJson?.bankSwipes) || 0
    )
  );

  const totalCreditSales = r2(
    dayData.totalCreditSales !== undefined && dayData.totalCreditSales !== null
      ? Number(dayData.totalCreditSales) || 0
      : dayData.creditSales !== undefined && dayData.creditSales !== null
      ? Number(dayData.creditSales) || 0
      : parsedJson?.totalCreditSales !== undefined && parsedJson?.totalCreditSales !== null
      ? Number(parsedJson.totalCreditSales) || 0
      : parsedJson?.creditSales !== undefined && parsedJson?.creditSales !== null
      ? Number(parsedJson.creditSales) || 0
      : r2(invCredit + entryCredit)
  );

  const cashSales = r2(
    dayData.cashSales !== undefined && dayData.cashSales !== null
      ? Number(dayData.cashSales) || 0
      : parsedJson?.cashSales !== undefined && parsedJson?.cashSales !== null
      ? Number(parsedJson.cashSales) || 0
      : invCash > 0
      ? invCash
      : Number(dayData.inflows) || 0
  );

  const salesReturns = r2(
    dayData.salesReturns !== undefined && dayData.salesReturns !== null
      ? Number(dayData.salesReturns) || 0
      : parsedJson?.salesReturns !== undefined && parsedJson?.salesReturns !== null
      ? Number(parsedJson.salesReturns) || 0
      : 0
  );

  const computedTotal = r2(Math.max(0, cashSales + totalBankSales - salesReturns));
  const totalWholeSales = computedTotal;

  return {
    cashSales,
    totalBankSales,
    totalCreditSales,
    salesReturns,
    totalWholeSales,
  };
}
