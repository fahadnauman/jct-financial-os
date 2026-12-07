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
}

export interface DatasheetEntryItem {
  id: string;
  type: string;
  title?: string;
  expenseCategory?: string;
  paymentMode?: string;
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
  cashReceived: number;
  closingBalance: number;
  totalSales: number;
  cashSales: number;
  creditSales: number;
  bankTransferTotal: number;
  posSwipesTotal: number;
  invoices: DatasheetInvoiceItem[];
  entries: DatasheetEntryItem[];
}

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const fmt = (n: number): string =>
  (Number(n) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function formatInvoiceMode(inv: DatasheetInvoiceItem): string {
  const m = String(inv.paymentMode || "CASH").toUpperCase();
  const termRaw = inv.posTerminalDevice || inv.terminal || inv.posTerminal || "";
  const term =
    termRaw === "AL_RAJHI"
      ? "Al Rajhi"
      : termRaw && termRaw !== "VISA_MC"
      ? termRaw
      : "SAB";
  if (m === "CREDIT_SALE" || m === "CREDIT") return "Credit";
  if (m === "BANK_TRANSFER" || m === "BANK") return `Bank - ${term}`;
  if (m === "POS_SWIPE" || m === "CARD" || m === "SWIPE") return `Card - ${term}`;
  if (m === "SPLIT" || inv.isSplit) return `Split (Cash+${term})`;
  return "Cash";
}

export function DatasheetPrintReport({
  date,
  branchName,
  statusLabel,
  openingBalance,
  cashReceived,
  closingBalance,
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

  // Inflow lists
  const creditRecdList = activeEntries.filter((e) => e.type === "CREDIT_RECD");
  const loanInList = activeEntries.filter((e) => e.type === "LOAN_IN");
  const otherInList = activeEntries.filter(
    (e) =>
      e.type !== "EXPENSE" &&
      e.type !== "CREDIT_RECD" &&
      e.type !== "LOAN_IN" &&
      e.type !== "CREDIT_SALE" &&
      e.type !== "SPLIT_SALE"
  );

  const creditRecdTotal = r2(creditRecdList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const loanInTotal = r2(loanInList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const otherInTotal = r2(otherInList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const allInflowsTotal = r2(cashSales + creditRecdTotal + loanInTotal + otherInTotal);

  // Outflow lists
  const expenseList = activeEntries.filter((e) => e.type === "EXPENSE");
  const cashPurchaseList = expenseList.filter(
    (e) => (e.expenseCategory || "").toLowerCase() === "cash purchase"
  );
  const creditPurchaseList = expenseList.filter(
    (e) => (e.expenseCategory || "").toLowerCase() === "credit purchase"
  );
  const creditPayList = expenseList.filter(
    (e) =>
      (e.expenseCategory || "").toLowerCase().includes("credit payment") ||
      (e.title || "").toLowerCase().includes("supplier credit payment")
  );
  const salesReturnList = expenseList.filter(
    (e) =>
      (e.expenseCategory || "").toLowerCase().includes("sales return") ||
      (e.title || "").toLowerCase().includes("sales return")
  );
  const businessCommList = expenseList.filter(
    (e) => (e.expenseCategory || "").toLowerCase() === "business commission"
  );
  const otherExpenseList = expenseList.filter(
    (e) =>
      !cashPurchaseList.includes(e) &&
      !creditPurchaseList.includes(e) &&
      !creditPayList.includes(e) &&
      !salesReturnList.includes(e) &&
      !businessCommList.includes(e)
  );

  const cashPurchaseTotal = r2(cashPurchaseList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const creditPurchaseTotal = r2(creditPurchaseList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const creditPayTotal = r2(creditPayList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const salesReturnTotal = r2(salesReturnList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const businessCommTotal = r2(businessCommList.reduce((s, e) => s + (Number(e.amount) || 0), 0));
  const otherExpensesTotal = r2(otherExpenseList.reduce((s, e) => s + (Number(e.amount) || 0), 0));

  // Chunk invoices dynamically into 3 side-by-side blocks (e.g. 1-7, 8-14, 15+)
  const minRowsPerBlock = Math.max(7, Math.ceil(activeInvoices.length / 3));
  const blocks = [0, 1, 2].map((bIdx) =>
    activeInvoices.slice(bIdx * minRowsPerBlock, (bIdx + 1) * minRowsPerBlock)
  );

  const inflowMaxRows = Math.max(4, creditRecdList.length, otherInList.length, loanInList.length);
  const outflowMaxRows = Math.max(
    4,
    cashPurchaseList.length,
    creditPurchaseList.length,
    creditPayList.length,
    salesReturnList.length
  );

  const labelFor = (e: DatasheetEntryItem): string =>
    (e.customerName || e.supplierName || e.staffName || e.title || e.note || "Entry").slice(0, 24);

  return (
    <div className="w-full bg-white text-black font-sans text-[10px] leading-tight p-2">
      {/* 1. Top Header & Opening/Closing Strip */}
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
            <span className="font-black uppercase text-[9px]">CASH RECEIVED:</span>
            <span className="font-mono font-black tabular-nums">SAR {fmt(cashReceived)}</span>
          </div>
          <div className="px-2 py-1 flex items-center justify-between">
            <span className="font-black uppercase text-[9px]">CLOSING BALANCE:</span>
            <span className="font-mono font-black tabular-nums">SAR {fmt(closingBalance)}</span>
          </div>
        </div>
      </div>

      {/* 2. Upper 7-Box Summary Matrix + Right Balance Box */}
      <div className="mt-1.5 grid grid-cols-8 border border-black text-[9.5px]">
        {/* Col 1: ERP TOTAL */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1">ERP TOTAL</div>
          <div className="space-y-0.5 font-mono tabular-nums">
            <div className="flex justify-between gap-1">
              <span>TOTAL SALES</span>
              <strong>{fmt(totalSales)}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>CASH</span>
              <strong>{fmt(cashSales)}</strong>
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
              <span>TOTAL</span>
              <strong>{fmt(cashSales)}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>FROM BANK</span>
              <strong>{fmt(bankTransferTotal)}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>CREDIT RECD</span>
              <strong>{fmt(creditRecdTotal)}</strong>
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
          </div>
        </div>

        {/* Col 4: CREDIT PURCHASE PAYMENT */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1 leading-tight">
            CREDIT PURCHASE PAYMENT
          </div>
          <div className="font-mono font-black text-right tabular-nums text-[11px] my-auto">
            {fmt(creditPayTotal)}
          </div>
        </div>

        {/* Col 5: SALES RETURN */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1">SALES RETURN</div>
          <div className="font-mono font-black text-right tabular-nums text-[11px] my-auto">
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
          </div>
        </div>

        {/* Col 7: EXPENSES */}
        <div className="border-r border-black p-1.5 flex flex-col justify-between">
          <div className="font-black uppercase border-b border-black pb-0.5 mb-1">EXPENSES</div>
          <div className="space-y-0.5 font-mono tabular-nums">
            <div className="flex justify-between gap-1">
              <span>BUS. COMM</span>
              <strong>{fmt(businessCommTotal)}</strong>
            </div>
            <div className="flex justify-between gap-1">
              <span>ALL OTHER</span>
              <strong>{fmt(otherExpensesTotal)}</strong>
            </div>
          </div>
        </div>

        {/* Col 8: Stacked Right Balance Box */}
        <div className="flex flex-col">
          <div className="border-b border-black p-1.5 flex-1 flex flex-col justify-center bg-neutral-100">
            <div className="font-black uppercase text-[8.5px]">BALANCE TO BE:</div>
            <div className="font-mono font-black text-[11px] tabular-nums text-right">
              SAR {fmt(closingBalance)}
            </div>
          </div>
          <div className="p-1.5 flex-1 flex flex-col justify-center">
            <div className="font-black uppercase text-[8.5px]">TOTAL CASH BALANCE:</div>
            <div className="font-mono font-black text-[11px] tabular-nums text-right">
              SAR {fmt(closingBalance)}
            </div>
          </div>
        </div>
      </div>

      {/* 3. Middle Split Section (CASH INFLOW DETAILS Left | CASH OUTFLOW Right) */}
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        {/* Left Table: CASH INFLOW DETAILS (3 Columns) */}
        <div className="border border-black">
          <div className="bg-neutral-200 border-b border-black px-2 py-1 text-center font-black uppercase tracking-wider text-[10px]">
            CASH INFLOW DETAILS
          </div>
          <table className="w-full border-collapse text-[9px]">
            <thead>
              <tr className="border-b border-black bg-neutral-50">
                <th className="border-r border-black px-1.5 py-1 text-left font-black w-1/3">
                  Credit Sale Amount Received
                </th>
                <th className="border-r border-black px-1.5 py-1 text-left font-black w-1/3">
                  Other Amount Received
                </th>
                <th className="px-1.5 py-1 text-left font-black w-1/3">
                  Loan In
                </th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: inflowMaxRows }).map((_, idx) => {
                const c = creditRecdList[idx];
                const o = otherInList[idx];
                const l = loanInList[idx];
                return (
                  <tr key={idx} className="border-b border-black/30 last:border-b-0">
                    <td className="border-r border-black px-1.5 py-0.5 align-top">
                      {c ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(c)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(c.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="border-r border-black px-1.5 py-0.5 align-top">
                      {o ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(o)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(o.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="px-1.5 py-0.5 align-top">
                      {l ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(l)}</span>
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

        {/* Right Table: CASH OUTFLOW (4 Columns) */}
        <div className="border border-black">
          <div className="bg-neutral-200 border-b border-black px-2 py-1 text-center font-black uppercase tracking-wider text-[10px]">
            CASH OUTFLOW
          </div>
          <table className="w-full border-collapse text-[9px]">
            <thead>
              <tr className="border-b border-black bg-neutral-50">
                <th className="border-r border-black px-1.5 py-1 text-left font-black w-1/4">
                  Cash Purchase
                </th>
                <th className="border-r border-black px-1.5 py-1 text-left font-black w-1/4">
                  Credit Purchase
                </th>
                <th className="border-r border-black px-1.5 py-1 text-left font-black w-1/4">
                  Credit Purchase Payment
                </th>
                <th className="px-1.5 py-1 text-left font-black w-1/4">
                  Sales Return
                </th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: outflowMaxRows }).map((_, idx) => {
                const cp = cashPurchaseList[idx];
                const crp = creditPurchaseList[idx];
                const pay = creditPayList[idx];
                const ret = salesReturnList[idx];
                return (
                  <tr key={idx} className="border-b border-black/30 last:border-b-0">
                    <td className="border-r border-black px-1.5 py-0.5 align-top">
                      {cp ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(cp)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(cp.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="border-r border-black px-1.5 py-0.5 align-top">
                      {crp ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(crp)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(crp.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="border-r border-black px-1.5 py-0.5 align-top">
                      {pay ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(pay)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(pay.amount)}</span>
                        </div>
                      ) : (
                        <span>&nbsp;</span>
                      )}
                    </td>
                    <td className="px-1.5 py-0.5 align-top">
                      {ret ? (
                        <div className="flex justify-between gap-1">
                          <span className="truncate">{labelFor(ret)}</span>
                          <span className="font-mono font-bold tabular-nums shrink-0">{fmt(ret.amount)}</span>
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
