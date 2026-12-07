"use client";

import React from "react";

export interface DatasheetInvoiceItem {
  invoiceNo?: string;
  branchInvNo?: string;
  customer?: string;
  customerName?: string;
  amount: number;
  netPayableAmount?: number;
  paymentMode?: string;
  posTerminal?: string;
  posTerminalDevice?: string;
  terminal?: string;
  bankPaymentMode?: string;
  isReturned?: boolean;
  isSplit?: boolean;
  splitCashAmount?: number;
  splitBankAmount?: number;
  splitBankMethod?: string;
  splitPosTerminal?: string;
}

export interface DatasheetEntryItem {
  id: string;
  type: string;
  title?: string;
  expenseCategory?: string;
  paymentMode?: string;
  terminal?: string;
  posTerminal?: string;
  posTerminalDevice?: string;
  splitBankMethod?: string;
  splitPosTerminal?: string;
  splitCashAmount?: number;
  splitBankAmount?: number;
  amount: number;
  isReturned?: boolean;
  customerName?: string;
  supplierName?: string;
  staffName?: string;
  note?: string;
  receiptNo?: string;
  linkedInvoiceNo?: string;
  linkedInvoiceNum?: string;
}

export interface DatasheetPrintReportProps {
  date: string;
  branchName: string;
  statusLabel: string;
  openingBalance: number;
  /** Actual cash collected / handed over to the Owner (Owner Take-Home / Cash Deposit) */
  cashReceived: number;
  /** Remaining closing cash / float after Owner Cash Received */
  closingBalance: number;
  /** Expected drawer closing balance (Balance To Be) after Owner Cash Received */
  expectedClosingBalance?: number;
  /** Actual counted drawer closing balance (Total Cash Balance) after Owner Cash Received */
  actualClosingBalance?: number;
  totalSales: number;
  cashSales: number;
  creditSales: number;
  bankTransferTotal: number;
  posSwipesTotal: number;
  invoices: DatasheetInvoiceItem[];
  entries: DatasheetEntryItem[];
}

type BankGroupKey = "SAB" | "SNB" | "Al Rajhi";

interface BankTxnRow {
  bank: BankGroupKey;
  ref: string;
  mode: "Card" | "Transfer";
  amount: number;
  isOutflow?: boolean;
}

interface ReceiptRow {
  label: string;
  mode: string;
  amount: number;
}

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const fmt = (n: number): string =>
  (Number(n) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function normalizeBankName(raw?: string): BankGroupKey {
  const upper = String(raw || "").toUpperCase();
  if (upper.includes("SNB")) return "SNB";
  if (upper.includes("RAJHI")) return "Al Rajhi";
  return "SAB";
}

function isBankOrCardMode(pm?: string): boolean {
  const upper = String(pm || "").toUpperCase();
  return [
    "CARD",
    "POS_SWIPE",
    "SWIPE",
    "VISA",
    "MADA",
    "MASTERCARD",
    "BANK",
    "BANK_TRANSFER",
    "SAB",
    "AL_RAJHI",
    "SNB",
  ].includes(upper);
}

function formatInvoiceMode(inv: DatasheetInvoiceItem): string {
  const m = String(inv.paymentMode || "CASH").toUpperCase();
  const termRaw = inv.splitPosTerminal || inv.posTerminalDevice || inv.terminal || inv.posTerminal || "";
  const term = normalizeBankName(termRaw);
  if (m === "CREDIT_SALE" || m === "CREDIT") return "Credit";
  if (m === "BANK_TRANSFER" || m === "BANK") return `Bank - ${term}`;
  if (m === "POS_SWIPE" || m === "CARD" || m === "SWIPE") return `Card - ${term}`;
  if (m === "SPLIT" || inv.isSplit) return `Split (Cash+${term})`;
  return "Cash";
}

function formatEntryMode(e: DatasheetEntryItem): string {
  const m = String(e.paymentMode || "CASH").toUpperCase();
  if (m === "CREDIT" || m === "PAY_LATER") return "Credit";
  if (isBankOrCardMode(m)) {
    const bank = normalizeBankName(e.terminal || e.posTerminalDevice || e.posTerminal || m);
    const kind = m.includes("TRANSFER") || m === "BANK" ? "Transfer" : "Card";
    return `${kind} (${bank})`;
  }
  return "Cash";
}

function formatExpenseReason(e: DatasheetEntryItem): string {
  const cat = (e.expenseCategory || "").trim();
  const rawTitle = (e.title || e.supplierName || e.staffName || e.customerName || e.note || "").trim();
  const shortCat = cat === "Business Commission" ? "Bus. Comm" : cat;
  if (shortCat && rawTitle && shortCat.toLowerCase() !== rawTitle.toLowerCase()) {
    return `${shortCat} — ${rawTitle}`;
  }
  return shortCat || rawTitle || "Expense";
}

export function DatasheetPrintReport({
  date,
  branchName,
  statusLabel,
  openingBalance,
  cashReceived,
  closingBalance,
  expectedClosingBalance,
  actualClosingBalance,
  totalSales,
  cashSales,
  creditSales,
  bankTransferTotal,
  posSwipesTotal,
  invoices,
  entries,
}: DatasheetPrintReportProps) {
  const activeInvoices = invoices.filter((i) => !i.isReturned);
  const activeEntries = entries.filter((e) => !e.isReturned);

  // ERP Total metrics
  const erpInvoiceCount = activeInvoices.length;
  const erpTotalGenerated = r2(
    erpInvoiceCount > 0
      ? activeInvoices.reduce((s, inv) => s + (Number(inv.amount) || 0), 0)
      : totalSales + creditSales
  );

  // Inflow lists (entries)
  const creditRecdList = activeEntries.filter((e) => e.type === "CREDIT_RECD");
  const loanInList = activeEntries.filter((e) => e.type === "LOAN_IN");
  const customerAdvanceList = activeEntries.filter((e) => e.type === "CUSTOMER_ADVANCE");
  const otherInList = activeEntries.filter(
    (e) =>
      e.type !== "EXPENSE" &&
      e.type !== "CREDIT_RECD" &&
      e.type !== "LOAN_IN" &&
      e.type !== "CUSTOMER_ADVANCE" &&
      e.type !== "CREDIT_SALE" &&
      e.type !== "SPLIT_SALE"
  );

  const creditRecdTotal = r2(creditRecdList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const loanInTotal = r2(loanInList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const customerAdvanceTotal = r2(customerAdvanceList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const otherInTotal = r2(otherInList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const allInflowsTotal = r2(
    cashSales + bankTransferTotal + posSwipesTotal + creditRecdTotal + loanInTotal + customerAdvanceTotal + otherInTotal
  );

  // Strictly classify Outflows: NEVER let Purchase rows (Cash, Bank/Card, or Credit/Pay Later) leak into EXPENSES
  const expenseEntries = activeEntries.filter((e) => e.type === "EXPENSE");
  const cashPurchaseList: DatasheetEntryItem[] = [];
  const creditPurchaseList: DatasheetEntryItem[] = [];
  const bankPurchaseList: DatasheetEntryItem[] = [];
  const creditPayList: DatasheetEntryItem[] = [];
  const salesReturnList: DatasheetEntryItem[] = [];
  const pureExpensesList: DatasheetEntryItem[] = [];

  for (const e of expenseEntries) {
    const cat = (e.expenseCategory || "").toLowerCase().trim();
    const pm = (e.paymentMode || "CASH").toUpperCase().trim();
    const titleLow = (e.title || "").toLowerCase();

    const isSalesReturn = cat.includes("sales return") || titleLow.includes("sales return");
    const isCreditPay =
      cat.includes("credit payment") ||
      cat.includes("credit purchase payment") ||
      titleLow.includes("supplier credit payment") ||
      titleLow.includes("credit purchase payment");
    const isCreditPurchase =
      cat === "credit purchase" ||
      pm === "CREDIT" ||
      pm === "PAY_LATER" ||
      titleLow.includes("credit purchase");
    const isBankMode = isBankOrCardMode(pm);
    const isPurchaseRow =
      cat === "purchase" ||
      cat === "cash purchase" ||
      cat === "bank purchase" ||
      titleLow.includes("cash purchase");

    if (isSalesReturn) {
      salesReturnList.push(e);
    } else if (isCreditPay) {
      creditPayList.push(e);
    } else if (isCreditPurchase) {
      creditPurchaseList.push(e);
    } else if (isPurchaseRow && isBankMode) {
      bankPurchaseList.push(e);
    } else if (isPurchaseRow) {
      cashPurchaseList.push(e);
    } else {
      pureExpensesList.push(e);
    }
  }

  const cashPurchaseTotal = r2(cashPurchaseList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const creditPurchaseTotal = r2(creditPurchaseList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const creditPayTotal = r2(creditPayList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const salesReturnTotal = r2(salesReturnList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const pureExpensesTotal = r2(pureExpensesList.reduce((s, e) => s + (Number(e.amount) || 0), 0));

  // Build unified Bank Transactions grouped by bank (SAB, SNB, Al Rajhi)
  const bankTxns: BankTxnRow[] = [];
  for (const inv of activeInvoices) {
    const m = String(inv.paymentMode || "CASH").toUpperCase();
    const invRef = inv.branchInvNo || inv.invoiceNo || inv.customerName || inv.customer || "Invoice";
    if (m === "BANK_TRANSFER" || m === "BANK") {
      bankTxns.push({
        bank: normalizeBankName(inv.posTerminalDevice || inv.terminal || inv.posTerminal),
        ref: invRef,
        mode: "Transfer",
        amount: r2(inv.netPayableAmount ?? inv.amount),
      });
    } else if (m === "POS_SWIPE" || m === "CARD" || m === "SWIPE") {
      bankTxns.push({
        bank: normalizeBankName(inv.posTerminalDevice || inv.terminal || inv.posTerminal),
        ref: invRef,
        mode: "Card",
        amount: r2(inv.netPayableAmount ?? inv.amount),
      });
    } else if ((m === "SPLIT" || inv.isSplit) && (Number(inv.splitBankAmount) || 0) > 0) {
      const splitMethod = String(inv.splitBankMethod || "").toUpperCase();
      bankTxns.push({
        bank: normalizeBankName(inv.splitPosTerminal || inv.posTerminalDevice || inv.terminal || inv.posTerminal),
        ref: `${invRef} (Split)`,
        mode: splitMethod === "BANK_TRANSFER" ? "Transfer" : "Card",
        amount: r2(Number(inv.splitBankAmount) || 0),
      });
    }
  }
  for (const e of activeEntries) {
    const pm = String(e.paymentMode || "CASH").toUpperCase();
    if (!isBankOrCardMode(pm)) continue;
    const bank = normalizeBankName(e.terminal || e.posTerminalDevice || e.posTerminal || pm);
    const isTransfer = pm.includes("TRANSFER") || pm === "BANK";
    const isOut = e.type === "EXPENSE";
    const ref = e.customerName || e.supplierName || e.staffName || e.title || e.expenseCategory || "Entry";
    bankTxns.push({
      bank,
      ref,
      mode: isTransfer ? "Transfer" : "Card",
      amount: r2(Number(e.amount) || 0),
      isOutflow: isOut,
    });
  }

  const bankGroups: { bank: BankGroupKey; items: BankTxnRow[]; net: number }[] = (
    ["SAB", "SNB", "Al Rajhi"] as BankGroupKey[]
  ).map((bankKey) => {
    const items = bankTxns.filter((t) => t.bank === bankKey);
    const net = r2(items.reduce((s, t) => s + (t.isOutflow ? -t.amount : t.amount), 0));
    return { bank: bankKey, items, net };
  });
  const netBankTotal = r2(
    bankTxns.length > 0
      ? bankTxns.reduce((s, t) => s + (t.isOutflow ? -t.amount : t.amount), 0)
      : bankTransferTotal + posSwipesTotal
  );

  // Build complete itemized CASH INFLOW DETAILS rows (every single payment received that day)
  const labelFor = (e: DatasheetEntryItem): string =>
    (e.customerName || e.supplierName || e.staffName || e.title || e.note || "Entry").slice(0, 26);

  const invoiceSaleReceipts: ReceiptRow[] = [];
  for (const inv of activeInvoices) {
    const m = String(inv.paymentMode || "CASH").toUpperCase();
    if (m === "CREDIT_SALE" || m === "CREDIT") continue;
    const invRef = inv.branchInvNo || inv.invoiceNo || inv.customerName || inv.customer || "Sale";
    if (m === "SPLIT" || inv.isSplit) {
      const cashPart = Number(inv.splitCashAmount) || 0;
      const bankPart = Number(inv.splitBankAmount) || 0;
      if (cashPart > 0) {
        invoiceSaleReceipts.push({ label: `${invRef} (Split)`, mode: "Cash", amount: r2(cashPart) });
      }
      if (bankPart > 0) {
        const bName = normalizeBankName(inv.splitPosTerminal || inv.posTerminalDevice || inv.terminal);
        const bKind = String(inv.splitBankMethod || "").toUpperCase() === "BANK_TRANSFER" ? "Transfer" : "Card";
        invoiceSaleReceipts.push({ label: `${invRef} (Split)`, mode: `${bKind}·${bName}`, amount: r2(bankPart) });
      }
    } else {
      invoiceSaleReceipts.push({
        label: invRef,
        mode: formatInvoiceMode(inv),
        amount: r2(inv.netPayableAmount ?? inv.amount),
      });
    }
  }
  const creditCollectionRows: ReceiptRow[] = [
    ...creditRecdList.map((c) => ({
      label: labelFor(c),
      mode: formatEntryMode(c),
      amount: r2(c.amount),
    })),
    ...invoiceSaleReceipts,
  ];
  const otherReceiptRows: ReceiptRow[] = [
    ...customerAdvanceList.map((a) => ({
      label: `${labelFor(a)} (Adv)`,
      mode: formatEntryMode(a),
      amount: r2(a.amount),
    })),
    ...otherInList.map((o) => ({
      label: labelFor(o),
      mode: formatEntryMode(o),
      amount: r2(o.amount),
    })),
  ];
  const loanInRows: ReceiptRow[] = loanInList.map((l) => ({
    label: labelFor(l),
    mode: formatEntryMode(l),
    amount: r2(l.amount),
  }));

  // Chunk invoices dynamically into 3 side-by-side blocks
  const minRowsPerBlock = Math.max(7, Math.ceil(activeInvoices.length / 3));
  const blocks = [0, 1, 2].map((bIdx) =>
    activeInvoices.slice(bIdx * minRowsPerBlock, (bIdx + 1) * minRowsPerBlock)
  );

  const inflowMaxRows = Math.max(4, creditCollectionRows.length, otherReceiptRows.length, loanInRows.length);
  const outflowMaxRows = Math.max(
    4,
    cashPurchaseList.length,
    creditPurchaseList.length,
    creditPayList.length,
    salesReturnList.length,
    pureExpensesList.length
  );

  const displayBalanceToBe = expectedClosingBalance ?? closingBalance;
  const displayTotalCashBalance = actualClosingBalance ?? closingBalance;

  return (
    <div className="w-full bg-white text-black font-sans text-[10px] leading-tight p-2">
      {/* 1. Top Header & Opening/Cash Received/Closing Strip */}
      <div className="border border-black">
        <div className="grid grid-cols-12 border-b border-black">
          <div className="col-span-3 border-r border-black px-2 py-1.5 font-bold">
            <span className="uppercase text-[9px] text-neutral-700 mr-1">DATE:</span>
            <span className="font-mono font-black">{date}</span>
          </div>
          <div className="col-span-6 border-r border-black px-2 py-1.5 text-center font-black text-xs tracking-wide uppercase">
            JCT DATASHEET REPORT — {branchName}
          </div>
          <div className="col-span-3 px-2 py-1.5 font-bold text-right">
            <span className="uppercase text-[9px] text-neutral-700 mr-1">STATUS:</span>
            <span className="font-mono font-black uppercase">{statusLabel}</span>
          </div>
        </div>
        <div className="grid grid-cols-3 bg-neutral-100">
          <div className="border-r border-black px-2 py-1 flex items-center justify-between">
            <span className="font-black uppercase text-[9px]">OPENING BALANCE:</span>
            <span className="font-mono font-black tabular-nums">SAR {fmt(openingBalance)}</span>
          </div>
          <div className="border-r border-black px-2 py-1 flex items-center justify-between">
            <span className="font-black uppercase text-[9px]">CASH RECEIVED (OWNER):</span>
            <span className="font-mono font-black tabular-nums">SAR {fmt(cashReceived)}</span>
          </div>
          <div className="px-2 py-1 flex items-center justify-between">
            <span className="font-black uppercase text-[9px]">CLOSING BALANCE:</span>
            <span className="font-mono font-black tabular-nums">SAR {fmt(displayTotalCashBalance)}</span>
          </div>
        </div>
      </div>

      {/* 2. Upper Summary Matrix + Bank Transactions + Right Balance Box */}
      <div className="mt-1.5 grid grid-cols-10 border border-black text-[9px]">
        {/* Col 1: ERP TOTAL */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1">ERP TOTAL</div>
          <div className="space-y-0.5 font-mono tabular-nums">
            <div className="flex justify-between gap-1">
              <span>INVOICES</span>
              <strong>{erpInvoiceCount}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>GENERATED</span>
              <strong>{fmt(erpTotalGenerated)}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>CASH / PAID</span>
              <strong>{fmt(totalSales)}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>CREDIT</span>
              <strong>{fmt(creditSales)}</strong>
            </div>
          </div>
        </div>

        {/* Col 2: CASH INFLOWS */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1">CASH INFLOWS</div>
          <div className="space-y-0.5 font-mono tabular-nums">
            <div className="flex justify-between gap-1">
              <span>CASH SALES</span>
              <strong>{fmt(cashSales)}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>FROM BANK</span>
              <strong>{fmt(r2(bankTransferTotal + posSwipesTotal))}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>CREDIT RECD</span>
              <strong>{fmt(creditRecdTotal)}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>LOAN / ADV</span>
              <strong>{fmt(r2(loanInTotal + customerAdvanceTotal + otherInTotal))}</strong>
            </div>
            <div className="flex justify-between gap-1 border-t border-black/30 pt-0.5">
              <span>ALL INFLOWS</span>
              <strong>{fmt(allInflowsTotal)}</strong>
            </div>
          </div>
        </div>

        {/* Col 3: PURCHASE */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1">PURCHASE</div>
          <div className="space-y-0.5 font-mono tabular-nums">
            <div className="flex justify-between gap-1">
              <span>CREDIT</span>
              <strong>{fmt(creditPurchaseTotal)}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>CASH</span>
              <strong>{fmt(cashPurchaseTotal)}</strong>
            </div>
            {bankPurchaseList.length > 0 && (
              <div className="flex justify-between gap-1">
                <span>BANK/CARD</span>
                <strong>{fmt(r2(bankPurchaseList.reduce((s, e) => s + (Number(e.amount) || 0), 0)))}</strong>
              </div>
            )}
          </div>
        </div>

        {/* Col 4: CREDIT PURCHASE PAYMENT */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1 leading-tight">
            CREDIT PURCHASE PAYMENT
          </div>
          <div className="font-mono font-black text-right tabular-nums text-[10.5px] my-auto">
            {fmt(creditPayTotal)}
          </div>
        </div>

        {/* Col 5: SALES RETURN */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1">SALES RETURN</div>
          <div className="font-mono font-black text-right tabular-nums text-[10.5px] my-auto">
            {fmt(salesReturnTotal)}
          </div>
        </div>

        {/* Col 6: TO BANK */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1">TO BANK</div>
          <div className="space-y-0.5 font-mono tabular-nums">
            <div className="flex justify-between gap-1">
              <span>TRANSFER</span>
              <strong>{fmt(bankTransferTotal)}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>SWIPES</span>
              <strong>{fmt(posSwipesTotal)}</strong>
            </div>
            <div className="flex justify-between gap-1 border-t border-black/30 pt-0.5">
              <span>NET BANK</span>
              <strong>{fmt(netBankTotal)}</strong>
            </div>
          </div>
        </div>

        {/* Col 7-8 (2 cols): BANK TRANSACTIONS (Itemized by SAB, SNB, Al Rajhi) */}
        <div className="col-span-2 border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1 flex justify-between">
            <span>BANK TRANSACTIONS</span>
            <span className="font-mono tabular-nums">NET {fmt(netBankTotal)}</span>
          </div>
          <div className="space-y-0.5 text-[8px] leading-tight">
            {bankTxns.length === 0 ? (
              <div className="text-neutral-500 italic">No card/bank transactions</div>
            ) : (
              bankGroups
                .filter((g) => g.items.length > 0)
                .map((g) => (
                  <div key={g.bank} className="border-b border-black/15 last:border-b-0 pb-0.5">
                    <div className="font-black uppercase flex justify-between text-[8px]">
                      <span>{g.bank}</span>
                      <span className="font-mono tabular-nums">{fmt(g.net)}</span>
                    </div>
                    {g.items.map((t, idx) => (
                      <div key={idx} className="flex justify-between gap-1 pl-1">
                        <span className="truncate">
                          {t.ref} ({t.mode})
                        </span>
                        <span className="font-mono font-bold tabular-nums shrink-0">
                          {t.isOutflow ? `-${fmt(t.amount)}` : fmt(t.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                ))
            )}
          </div>
        </div>

        {/* Col 9: EXPENSES (Itemized with Category + Exact Reason/Title + Amount, ZERO Purchases) */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1">EXPENSES</div>
          <div className="space-y-0.5 text-[8px] leading-tight flex-1">
            {pureExpensesList.length === 0 ? (
              <div className="text-neutral-500 italic">No expenses</div>
            ) : (
              pureExpensesList.map((exp, idx) => (
                <div key={exp.id || idx} className="flex justify-between gap-1">
                  <span className="truncate">{formatExpenseReason(exp)}</span>
                  <strong className="font-mono tabular-nums shrink-0">{fmt(exp.amount)}</strong>
                </div>
              ))
            )}
          </div>
          <div className="flex justify-between gap-1 border-t border-black/30 pt-0.5 mt-0.5 font-mono tabular-nums">
            <span>TOTAL</span>
            <strong>{fmt(pureExpensesTotal)}</strong>
          </div>
        </div>

        {/* Col 10: Stacked Right Balance Box */}
        <div className="flex flex-col">
          <div className="border-b border-black p-1.5 flex-1 flex flex-col justify-center bg-neutral-100">
            <div className="font-black uppercase text-[8px]">BALANCE TO BE:</div>
            <div className="font-mono font-black text-[10.5px] tabular-nums text-right">
              SAR {fmt(displayBalanceToBe)}
            </div>
          </div>
          <div className="p-1.5 flex-1 flex flex-col justify-center">
            <div className="font-black uppercase text-[8px]">TOTAL CASH BALANCE:</div>
            <div className="font-mono font-black text-[10.5px] tabular-nums text-right">
              SAR {fmt(displayTotalCashBalance)}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Middle Split Section (CASH INFLOW DETAILS Left | CASH OUTFLOW 5-Col Right) */}
      <div className="mt-1.5 grid grid-cols-12 gap-2">
        {/* Left Table: CASH INFLOW DETAILS (3 Columns, 5/12 width) */}
        <div className="col-span-5 border border-black">
          <div className="bg-neutral-200 border-b border-black px-2 py-1 text-center font-black uppercase tracking-wider text-[10px]">
            CASH INFLOW DETAILS
          </div>
          <table className="w-full border-collapse text-[8.5px]">
            <thead>
              <tr className="border-b border-black bg-neutral-50">
                <th className="border-r border-black px-1 py-1 text-left font-black w-[42%]">
                  Sales &amp; Credit Collections
                </th>
                <th className="border-r border-black px-1 py-1 text-left font-black w-[32%]">
                  Other / Adv. Received
                </th>
                <th className="px-1 py-1 text-left font-black w-[26%]">
                  Loan In
                </th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: inflowMaxRows }).map((_, idx) => {
                const c = creditCollectionRows[idx];
                const o = otherReceiptRows[idx];
                const l = loanInRows[idx];
                return (
                  <tr key={idx} className="border-b border-black/30 last:border-b-0">
                    <td className="border-r border-black px-1 py-0.5 align-top">
                      {c ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">
                            {c.label} <span className="text-[7.5px] text-neutral-600">[{c.mode}]</span>
                          </span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(c.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="border-r border-black px-1 py-0.5 align-top">
                      {o ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">
                            {o.label} <span className="text-[7.5px] text-neutral-600">[{o.mode}]</span>
                          </span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(o.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="px-1 py-0.5 align-top">
                      {l ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">
                            {l.label} <span className="text-[7.5px] text-neutral-600">[{l.mode}]</span>
                          </span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(l.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Right Table: CASH OUTFLOW (5 Columns, 7/12 width) */}
        <div className="col-span-7 border border-black">
          <div className="bg-neutral-200 border-b border-black px-2 py-1 text-center font-black uppercase tracking-wider text-[10px]">
            CASH OUTFLOW
          </div>
          <table className="w-full border-collapse text-[8.5px]">
            <thead>
              <tr className="border-b border-black bg-neutral-50">
                <th className="border-r border-black px-1 py-1 text-left font-black w-1/5">
                  Cash Purchase
                </th>
                <th className="border-r border-black px-1 py-1 text-left font-black w-1/5">
                  Credit Purchase
                </th>
                <th className="border-r border-black px-1 py-1 text-left font-black w-1/5">
                  Credit Purchase Payment
                </th>
                <th className="border-r border-black px-1 py-1 text-left font-black w-1/5">
                  Sales Return
                </th>
                <th className="px-1 py-1 text-left font-black w-1/5">
                  Expenses
                </th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: outflowMaxRows }).map((_, idx) => {
                const cp = cashPurchaseList[idx];
                const crp = creditPurchaseList[idx];
                const pay = creditPayList[idx];
                const ret = salesReturnList[idx];
                const exp = pureExpensesList[idx];
                return (
                  <tr key={idx} className="border-b border-black/30 last:border-b-0">
                    <td className="border-r border-black px-1 py-0.5 align-top">
                      {cp ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(cp)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(cp.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="border-r border-black px-1 py-0.5 align-top">
                      {crp ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(crp)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(crp.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="border-r border-black px-1 py-0.5 align-top">
                      {pay ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(pay)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(pay.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="border-r border-black px-1 py-0.5 align-top">
                      {ret ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(ret)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(ret.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="px-1 py-0.5 align-top">
                      {exp ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{formatExpenseReason(exp)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(exp.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Bottom Full-Width Section: SALE DETAILS (3-Block Side-by-Side Invoice Grid) */}
      <div className="mt-1.5 border border-black">
        <div className="bg-neutral-200 border-b border-black px-2 py-1 text-center font-black uppercase tracking-wider text-[10px]">
          SALE DETAILS ({activeInvoices.length} Invoices)
        </div>
        <div className="grid grid-cols-3 divide-x divide-black">
          {blocks.map((blockInvs, bIdx) => (
            <table key={bIdx} className="w-full border-collapse text-[9px]">
              <thead>
                <tr className="border-b border-black bg-neutral-50">
                  <th className="border-r border-black px-1 py-0.5 text-center font-black w-7">#</th>
                  <th className="border-r border-black px-1.5 py-0.5 text-left font-black">Invoice No</th>
                  <th className="border-r border-black px-1.5 py-0.5 text-right font-black">Amount Received</th>
                  <th className="px-1.5 py-0.5 text-left font-black">Mode of Pay</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: minRowsPerBlock }).map((_, rIdx) => {
                  const inv = blockInvs[rIdx];
                  const slNo = bIdx * minRowsPerBlock + rIdx + 1;
                  const invCode = inv ? inv.branchInvNo || inv.invoiceNo || "-" : "";
                  const amt = inv ? inv.netPayableAmount ?? inv.amount : 0;
                  return (
                    <tr key={rIdx} className="border-b border-black/25 last:border-b-0">
                      <td className="border-r border-black px-1 py-0.5 text-center font-mono text-[8.5px]">
                        {slNo}
                      </td>
                      <td className="border-r border-black px-1.5 py-0.5 font-mono truncate max-w-[90px]">
                        {inv ? invCode : "\u00A0"}
                      </td>
                      <td className="border-r border-black px-1.5 py-0.5 text-right font-mono font-bold tabular-nums">
                        {inv ? fmt(amt) : "\u00A0"}
                      </td>
                      <td className="px-1.5 py-0.5 truncate max-w-[95px]">
                        {inv ? formatInvoiceMode(inv) : "\u00A0"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}
        </div>
      </div>

      {/* 5. Clean Signature Footer */}
      <div className="mt-2 pt-2 border-t border-black flex items-center justify-between text-[9.5px] font-bold">
        <div>
          Prepared By (Branch Staff): ___________________________
        </div>
        <div>
          Verified By (Owner: Nazim &amp; Nadeem): ___________________________
        </div>
      </div>
    </div>
  );
}
