"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Zap,
  Receipt,
  ShoppingCart,
  CreditCard,
  RotateCcw,
  FileText,
  Check,
  Trash2,
  Eye,
  Upload,
  Calendar,
  Clock,
  Store,
  DollarSign,
  AlertCircle,
  Smartphone,
  Monitor,
  RefreshCw,
  Search,
} from "lucide-react";
import { PartyDropdownSelector, type PartyItem } from "./PartyDropdownSelector";
import { saudiTodayIso, saudiParts, addSaudiDays, saudiTime12, normalizeSessionDateToIso } from "../lib/saudi-time";
import { getDefaultBankForBranch, normalizeBranch } from "../lib/auth-audit";
import { computeStaffAdvanceBalance, type StaffLoanLogLike } from "../lib/staff-loan-metrics";
import type { BranchId, PocketTransaction, PocketType } from "../lib/pocket-bridge";

export type QuickLogType = "EXPENSE" | "PURCHASE" | "SALES_BILL" | "POS_SWIPE" | "CREDIT_SUPPLIER" | "SALES_RETURN" | "LOAN_IN" | "CUSTOMER_ADVANCE";

interface ExpressQuickLogViewProps {
  branchId: string;
  branchName: string;
  isOwner?: boolean;
  currentUserRole?: string;
  activeSessionDate?: string;
  liveParties?: PartyItem[];
  supplierBills?: Array<{
    id: string;
    supplierName: string;
    amount: number;
    originalAmount?: number;
    category: string;
    paymentMode?: string;
  }>;
  advances?: Array<{
    id: string;
    direction: string;
    partyName: string;
    remainingBalance: number;
    status: string;
  }>;
  liveInvoices?: Array<{
    internalId?: string;
    id?: string;
    invoiceNo: string;
    branchInvNo?: string;
    seqInvoiceNo?: string;
    customer?: string;
    customerName?: string;
    amount: number;
    originalAmount?: number;
    paymentMode?: string;
    isReturned?: boolean;
  }>;
  onSyncWithRegister?: (entry: {
    type: QuickLogType;
    payload: Record<string, unknown>;
  }) => void;
  onDeleteSyncedEntry?: (id: string, clientTxnId?: string) => void;
  onPreviewBill?: (url: string) => void;
}

const EXPENSE_CATEGORIES = [
  "Food",
  "Water",
  "Salary",
  "Staff Advance",
  "🤝 Loan Out",
  "Medical Expenses",
  "Staff Expenses",
  "Business Commission",
  "Shop Maintenance",
  "Fuel / Vehicle",
  "Freight",
  "Other Expenses",
];

const TERMINALS = [
  { id: "SAB", label: "SAB" },
  { id: "AL_RAJHI", label: "Al Rajhi" },
  { id: "SNB", label: "SNB" },
  { id: "BANK_TRANSFER", label: "Bank Transfer" },
];

const NETWORKS = [
  { id: "mada", label: "mada" },
  { id: "visa", label: "Visa" },
  { id: "mastercard", label: "Mastercard" },
];

const RETURN_REASONS = [
  "Defective / Damaged Goods",
  "Wrong Item Supplied",
  "Customer Cancelled",
  "Billing Error",
  "Other",
];

const fmt = (n: number) =>
  Number(n || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function ExpressQuickLogView({
  branchId,
  branchName,
  isOwner = false,
  currentUserRole = "STAFF",
  activeSessionDate,
  liveParties = [],
  supplierBills = [],
  advances = [],
  liveInvoices = [],
  onSyncWithRegister,
  onDeleteSyncedEntry,
  onPreviewBill,
}: ExpressQuickLogViewProps) {
  const [activeType, setActiveType] = useState<QuickLogType>("EXPENSE");

  // Common Form States
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [hasBill, setHasBill] = useState(false);
  const [billFile, setBillFile] = useState<File | null>(null);
  const [billPdfUrl, setBillPdfUrl] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Expense specific
  const [expenseCategory, setExpenseCategory] = useState("Food");
  const [expensePaymentMode, setExpensePaymentMode] = useState<"CASH" | "CARD" | "BANK_TRANSFER">("CASH");
  const [expenseCommInvNo, setExpenseCommInvNo] = useState("");
  const [expenseCommRecipient, setExpenseCommRecipient] = useState("");
  const [loanSubType, setLoanSubType] = useState<"GENERAL" | "LOAN_OUT_ADVANCE">("GENERAL");
  const [loanPartyType, setLoanPartyType] = useState<"STAFF" | "SUPPLIER" | "CUSTOMER" | "GENERAL">("STAFF");
  const [loanStaffId, setLoanStaffId] = useState("");
  const [loanStaffSearch, setLoanStaffSearch] = useState("");
  const [loanDate, setLoanDate] = useState(() => activeSessionDate || saudiTodayIso());
  const [loanRecipient, setLoanRecipient] = useState("");
  const [loanReturnDate, setLoanReturnDate] = useState("");

  // Loan In specific
  const [loanInPartyType, setLoanInPartyType] = useState<"STAFF" | "SUPPLIER" | "CUSTOMER" | "GENERAL">("STAFF");
  const [loanInStaffId, setLoanInStaffId] = useState("");
  const [loanInStaffSearch, setLoanInStaffSearch] = useState("");
  const [loanInPartyName, setLoanInPartyName] = useState("");
  const [loanInDate, setLoanInDate] = useState(() => activeSessionDate || saudiTodayIso());
  const [loanInPaymentMode, setLoanInPaymentMode] = useState<"CASH" | "BANK_TRANSFER" | "CARD">("CASH");
  const [loanInTerminal, setLoanInTerminal] = useState<string>(() => getDefaultBankForBranch(branchId));

  // Uninvoiced Customer Advance specific
  const [custAdvCustomer, setCustAdvCustomer] = useState("");
  const [custAdvMode, setCustAdvMode] = useState<"CASH" | "BANK_TRANSFER" | "CARD">("CASH");
  const [custAdvTerminal, setCustAdvTerminal] = useState<string>(() => getDefaultBankForBranch(branchId));

  // Owner Staff Roster (all branches) for Loan In / Loan Out
  const [ownerStaffList, setOwnerStaffList] = useState<
    Array<{ id: string; name: string; branch: string; role?: string | null; payrollLogs?: StaffLoanLogLike[] }>
  >([]);

  const fetchOwnerStaff = async () => {
    try {
      const res = await fetch("/api/staff", {
        cache: "no-store",
        headers: {
          "x-user-is-owner": String(Boolean(isOwner)),
          "x-user-role": isOwner ? "OWNER" : currentUserRole,
        },
      });
      const data = await res.json();
      if (Array.isArray(data?.staff)) {
        const sorted = [...data.staff].sort((a, b) => {
          const aMatch = normalizeBranch(a.branch) === normalizeBranch(branchId) ? 0 : 1;
          const bMatch = normalizeBranch(b.branch) === normalizeBranch(branchId) ? 0 : 1;
          if (aMatch !== bMatch) return aMatch - bMatch;
          return String(a.name).localeCompare(String(b.name));
        });
        setOwnerStaffList(sorted);
        if (sorted.length > 0) {
          setLoanStaffId((prev) => (sorted.some((s) => s.id === prev) ? prev : sorted[0].id));
          setLoanInStaffId((prev) => (sorted.some((s) => s.id === prev) ? prev : sorted[0].id));
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void fetchOwnerStaff();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId]);

  // Purchase specific
  const [purchaseSupplier, setPurchaseSupplier] = useState("");
  const [purchaseInvoiceRef, setPurchaseInvoiceRef] = useState("");
  const [purchasePaymentMode, setPurchasePaymentMode] = useState<"CASH" | "CARD" | "BANK_TRANSFER" | "CREDIT">("CASH");
  const [purchaseTerminal, setPurchaseTerminal] = useState<string>(() => getDefaultBankForBranch(branchId));
  const [purchaseAdvanceAmt, setPurchaseAdvanceAmt] = useState("");
  const [purchaseAdvanceMode, setPurchaseAdvanceMode] = useState<"CASH" | "BANK_TRANSFER" | "CARD">("CASH");
  const [purchaseAdvanceTerminal, setPurchaseAdvanceTerminal] = useState<string>(() => getDefaultBankForBranch(branchId));
  const [purchaseFollowUpDate, setPurchaseFollowUpDate] = useState<string | null>(null);

  // Sales Bill specific
  const [salesInvoiceNo, setSalesInvoiceNo] = useState("");
  const [salesSeqNo, setSalesSeqNo] = useState("");
  const [salesCustomer, setSalesCustomer] = useState("");
  const [salesPaymentMode, setSalesPaymentMode] = useState<"CASH" | "CARD" | "SPLIT" | "CREDIT_SALE">("CASH");
  const [salesTerminal, setSalesTerminal] = useState<string>(() => getDefaultBankForBranch(branchId));
  const [salesNetwork, setSalesNetwork] = useState("mada");
  const [salesAdvanceAmount, setSalesAdvanceAmount] = useState("");
  const [salesAdvanceMode, setSalesAdvanceMode] = useState<"CASH" | "BANK_TRANSFER" | "CARD">("CASH");

  // POS Swipe specific
  const [posTerminal, setPosTerminal] = useState<string>(() => getDefaultBankForBranch(branchId));
  const [posNetwork, setPosNetwork] = useState("mada");
  const [posSlipNo, setPosSlipNo] = useState("");

  useEffect(() => {
    const defaultBank = getDefaultBankForBranch(branchId);
    setPosTerminal(defaultBank);
    setSalesTerminal(defaultBank);
    setPurchaseAdvanceTerminal(defaultBank);
    setPurchaseTerminal(defaultBank);
    setLoanInTerminal(defaultBank);
    setCustAdvTerminal(defaultBank);
  }, [branchId]);

  // Sales Return specific
  const [returnBillMode, setReturnBillMode] = useState<"WITH_BILL" | "WITHOUT_BILL">("WITH_BILL");
  const [returnInvoiceNo, setReturnInvoiceNo] = useState("");
  const [returnSearchResults, setReturnSearchResults] = useState<
    Array<{
      id: string;
      source: "TODAY" | "ARCHIVE";
      invoiceNo: string;
      salesNo?: string;
      customerName: string;
      amount: number;
      paymentMode: string;
      date: string;
    }>
  >([]);
  const [showReturnDropdown, setShowReturnDropdown] = useState(false);
  const [returnSalesNo, setReturnSalesNo] = useState("");
  const [returnCustomer, setReturnCustomer] = useState("");
  const [returnRefundMode, setReturnRefundMode] = useState<"CASH_REFUND" | "CARD_BANK_REVERSAL" | "CREDIT_NOTE">("CASH_REFUND");
  const [returnReason, setReturnReason] = useState(RETURN_REASONS[0]);

  // Credit Purchase Payment specific
  const [creditSupplier, setCreditSupplier] = useState("");
  const [creditPaymentMode, setCreditPaymentMode] = useState<"CASH" | "BANK_TRANSFER" | "CARD">("CASH");
  const [creditDueDate, setCreditDueDate] = useState<string>(() => addSaudiDays(7));
  const [creditInvoiceRef, setCreditInvoiceRef] = useState("");

  // Live Saudi AST Date Lock (auto-resets feed at 00:00 AST)
  const [liveSaudiToday, setLiveSaudiToday] = useState<string>(() => saudiTodayIso());
  useEffect(() => {
    const timer = setInterval(() => {
      const next = saudiTodayIso();
      setLiveSaudiToday((prev) => (prev !== next ? next : prev));
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Live Activity Feed
  const [activityFeed, setActivityFeed] = useState<PocketTransaction[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const feedListRef = useRef<HTMLDivElement>(null);

  // Instant Live Merge: Today's Bank/POS Match + Today's Pocket Activity
  const unifiedPartyDirectory = useMemo<PartyItem[]>(() => {
    const merged: PartyItem[] = [];
    const seen = new Set<string>();
    const addParty = (item: PartyItem) => {
      const clean = (item.name || "").trim();
      if (!clean || clean.length < 2) return;
      const upper = clean.toUpperCase();
      if (seen.has(upper)) return;
      seen.add(upper);
      merged.push({ ...item, name: clean });
    };

    for (const lp of liveParties) {
      addParty(lp);
    }
    for (const tx of activityFeed) {
      if (tx.recipientName && tx.recipientName !== "Express Logger" && tx.recipientName !== "Manual POS Entry") {
        addParty({
          name: tx.recipientName,
          partyType: tx.type === "PURCHASE" || tx.type === "SUPPLIER_ADVANCE" ? "SUPPLIER" : "CUSTOMER",
          branch: tx.branch,
          lastAmount: tx.amount,
          sourceTag: "Today's Entry",
        });
      }
    }
    return merged;
  }, [liveParties, activityFeed]);

  const effectiveDate = activeSessionDate && /^\d{4}-\d{2}-\d{2}$/.test(activeSessionDate)
    ? activeSessionDate
    : liveSaudiToday;

  const formattedFeedDatePill = useMemo(() => {
    try {
      const d = new Date(`${effectiveDate}T12:00:00+03:00`);
      return d.toLocaleDateString("en-US", {
        timeZone: "Asia/Riyadh",
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch {
      return effectiveDate;
    }
  }, [effectiveDate]);

  // Load today's activity feed from /api/pocket (strictly filtered to effectiveDate Saudi AST)
  const loadFeed = async () => {
    setFeedLoading(true);
    try {
      const qBranch = branchId && branchId !== "ALL" ? branchId : "JCT_HARDWARE_JOTUN";
      const res = await fetch(`/api/pocket?branch=${encodeURIComponent(qBranch)}&date=${encodeURIComponent(effectiveDate)}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.transactions)) {
          const strictDaily = (data.transactions as PocketTransaction[]).filter((tx) => {
            const txDate = tx.date || (tx.createdAt ? saudiTodayIso(new Date(tx.createdAt)) : effectiveDate);
            return txDate === effectiveDate;
          });
          setActivityFeed(strictDaily.reverse());
        }
      }
    } catch (err) {
      console.warn("Express feed fetch error:", err);
    } finally {
      setFeedLoading(false);
    }
  };

  useEffect(() => {
    void loadFeed();
    const interval = setInterval(() => {
      if (typeof document !== "undefined") {
        if (document.visibilityState === "hidden") return;
        const active = document.activeElement as HTMLElement | null;
        if (
          active &&
          (active.tagName === "INPUT" ||
            active.tagName === "TEXTAREA" ||
            active.tagName === "SELECT" ||
            active.isContentEditable)
        ) {
          return;
        }
        if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return;
      }
      void loadFeed();
    }, 6000);
    const onVisible = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void loadFeed();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [branchId, effectiveDate]);

  const runReturnInvoiceSearch = async (query: string) => {
    setReturnInvoiceNo(query);
    const q = query.trim().toLowerCase();
    if (!q) {
      setReturnSearchResults([]);
      setShowReturnDropdown(false);
      return;
    }
    const candidates: typeof returnSearchResults = [];
    const seen = new Set<string>();
    for (const inv of liveInvoices) {
      const bInv = (inv.branchInvNo || inv.invoiceNo || "").toLowerCase();
      const seq = (inv.seqInvoiceNo || "").toLowerCase();
      const cust = (inv.customerName || inv.customer || "").toLowerCase();
      const amtStr = String(inv.amount || "");
      if (bInv.includes(q) || seq.includes(q) || cust.includes(q) || amtStr.includes(q)) {
        const key = inv.internalId || inv.id || inv.invoiceNo;
        if (!seen.has(key)) {
          seen.add(key);
          candidates.push({
            id: key,
            source: "TODAY",
            invoiceNo: inv.branchInvNo || inv.invoiceNo,
            salesNo: inv.seqInvoiceNo || undefined,
            customerName: inv.customerName || inv.customer || "Customer",
            amount: Number(inv.amount) || 0,
            paymentMode: inv.paymentMode || "CASH",
            date: "TODAY",
          });
        }
      }
    }
    setReturnSearchResults(candidates);
    setShowReturnDropdown(true);
    if (q.length >= 2) {
      try {
        const res = await fetch(
          `/api/invoices/search?branch=${encodeURIComponent(branchId)}&q=${encodeURIComponent(query.trim())}`
        );
        if (res.ok) {
          const data = await res.json();
          const rows = Array.isArray(data?.results) ? data.results : [];
          for (const r of rows) {
            const key = `db-${r.id}`;
            if (!seen.has(key)) {
              seen.add(key);
              candidates.push({
                id: key,
                source: "ARCHIVE",
                invoiceNo: r.branchInvNo || r.invoiceNo,
                customerName: r.partyName || "Customer",
                amount: Number(r.amount) || 0,
                paymentMode: r.paymentMode || "CASH",
                date: r.date || "",
              });
            }
          }
          setReturnSearchResults([...candidates]);
        }
      } catch {
        // ignore search error
      }
    }
  };

  // Auto focus amount input on tab switch
  useEffect(() => {
    setAmount("");
    setErrorMsg(null);
    setTimeout(() => {
      amountInputRef.current?.focus({ preventScroll: true });
    }, 50);
  }, [activeType]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  // Upload bill / receipt
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBillFile(file);
    setUploadingFile(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("branch", branchId);
      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        setBillPdfUrl(data.url);
        setHasBill(true);
        showToast("📎 Bill file attached successfully");
      }
    } catch (err) {
      console.error("Bill upload failed:", err);
      setErrorMsg("Failed to upload bill receipt");
    } finally {
      setUploadingFile(false);
    }
  };

  // Instant Round Off for Sales Bill
  const handleRoundOffAmount = () => {
    const val = parseFloat(amount);
    if (Number.isFinite(val) && val > 0) {
      const floored = Math.floor(val);
      setAmount(String(floored));
      showToast(`✂️ Rounded down to SAR ${floored}.00`);
    }
  };

  // Submit Handler
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const numAmt = parseFloat(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setErrorMsg("Please enter a valid SAR amount greater than 0.");
      amountInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    const clientTxnId = `expr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nowTime = saudiTime12(new Date(), true);

    try {
      let pocketType: PocketType = "EXPENSE";
      let category = "";
      let recipientName = "";
      let paymentSource = "DRAWER_CASH";
      let paymentMode = "CASH";
      let supplierInvoiceNum: string | null = null;
      let finalNote = notes.trim();

      if (activeType === "EXPENSE") {
        pocketType = "EXPENSE";
        if (expenseCategory === "🤝 Loan Out") {
          const staffMatch =
            loanPartyType === "STAFF"
              ? ownerStaffList.find((s) => s.id === (loanStaffId || ownerStaffList[0]?.id)) || null
              : null;
          if (loanPartyType === "STAFF" && !staffMatch) {
            setErrorMsg("Please select a Staff Member from Owner Staff Profiles.");
            setSubmitting(false);
            return;
          }
          if (loanPartyType !== "STAFF" && !loanRecipient.trim()) {
            setErrorMsg("Recipient / Party Name is required for Loan Out.");
            setSubmitting(false);
            return;
          }
          category = loanSubType === "LOAN_OUT_ADVANCE" ? "Loan Out Advance" : "Loan Out";
          recipientName = staffMatch ? staffMatch.name : loanRecipient.trim();
          finalNote = `${category} — ${recipientName}${
            loanReturnDate ? ` (Return by ${loanReturnDate})` : ""
          }${finalNote ? ` · ${finalNote}` : ""}`;
          if (staffMatch) {
            void fetch("/api/payroll", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                staffId: staffMatch.id,
                type: "LOAN_OUT",
                amount: numAmt,
                branch: branchId,
                date: normalizeSessionDateToIso(loanDate) || effectiveDate,
                note: notes.trim() || `${category} — ${staffMatch.name}`,
                source: expensePaymentMode === "CASH" ? "REGISTER_DRAWER" : "BANK_TRANSFER",
                paymentMode: expensePaymentMode,
                clientTxnId,
                skipPocketSync: true,
              }),
            }).then(() => fetchOwnerStaff()).catch(() => {});
          }
        } else {
          category = expenseCategory;
          recipientName =
            expenseCategory === "Business Commission" && expenseCommRecipient.trim()
              ? expenseCommRecipient.trim()
              : "Express Logger";
        }
        paymentSource = expensePaymentMode === "CASH" ? "DRAWER_CASH" : "BANK_TRANSFER";
        paymentMode = expensePaymentMode;
        if (expenseCategory === "Business Commission") {
          supplierInvoiceNum = expenseCommInvNo.trim() || null;
          finalNote = `[Cross-Tender Commission] Business Commission${
            expenseCommInvNo.trim() ? ` — Inv #${expenseCommInvNo.trim()}` : ""
          }${
            expenseCommRecipient.trim() ? ` (${expenseCommRecipient.trim()})` : ""
          }${finalNote ? ` · ${finalNote}` : ""}`;
        }
      } else if (activeType === "CUSTOMER_ADVANCE") {
        if (!custAdvCustomer.trim()) {
          setErrorMsg("Customer Name is required for Customer Advance.");
          setSubmitting(false);
          return;
        }
        pocketType = "CUSTOMER_ADVANCE";
        category = "Customer Advance (No Invoice Yet)";
        recipientName = custAdvCustomer.trim();
        paymentSource = custAdvMode === "CASH" ? "DRAWER_CASH" : "BANK_TRANSFER";
        paymentMode = custAdvMode;
        finalNote = `Uninvoiced Customer Advance — ${recipientName}${finalNote ? ` · ${finalNote}` : ""}`;
        void fetch("/api/advances", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientTxnId,
            branch: branchId,
            direction: "CUSTOMER_ADVANCE_IN",
            partyName: recipientName,
            totalAdvanceAmount: numAmt,
            paymentMode: custAdvMode === "CASH" ? "CASH" : custAdvTerminal,
            notes: finalNote,
          }),
        }).catch(() => {});
      } else if (activeType === "LOAN_IN") {
        const staffMatch =
          loanInPartyType === "STAFF"
            ? ownerStaffList.find((s) => s.id === (loanInStaffId || ownerStaffList[0]?.id)) || null
            : null;
        if (loanInPartyType === "STAFF" && !staffMatch) {
          setErrorMsg("Please select a Staff Member from Owner Staff Profiles.");
          setSubmitting(false);
          return;
        }
        if (loanInPartyType !== "STAFF" && !loanInPartyName.trim()) {
          setErrorMsg("Party / Source Name is required for Loan In.");
          setSubmitting(false);
          return;
        }
        pocketType = "CREDIT_COLLECTION";
        category = "Loan In";
        recipientName = staffMatch ? staffMatch.name : loanInPartyName.trim();
        paymentSource = loanInPaymentMode === "CASH" ? "DRAWER_CASH" : "BANK_TRANSFER";
        paymentMode = loanInPaymentMode;
        finalNote = `Loan In — ${recipientName}${finalNote ? ` · ${finalNote}` : ""}`;
        if (staffMatch) {
          void fetch("/api/payroll", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              staffId: staffMatch.id,
              type: "LOAN_IN",
              amount: numAmt,
              branch: branchId,
              date: normalizeSessionDateToIso(loanInDate) || effectiveDate,
              note: notes.trim() || `Loan In (Repayment) — ${staffMatch.name}`,
              source: loanInPaymentMode === "CASH" ? "REGISTER_DRAWER" : "BANK_TRANSFER",
              paymentMode: loanInPaymentMode === "CASH" ? "CASH" : loanInTerminal,
              clientTxnId,
              skipPocketSync: true,
            }),
          }).then(() => fetchOwnerStaff()).catch(() => {});
        }
      } else if (activeType === "CREDIT_SUPPLIER") {
        if (!creditSupplier.trim()) {
          setErrorMsg("Supplier / Company Name is required for Credit Purchase Payment.");
          setSubmitting(false);
          return;
        }
        pocketType = "PURCHASE";
        category = "Supplier Credit Payment";
        recipientName = creditSupplier.trim();
        paymentSource =
          creditPaymentMode === "CASH"
            ? "DRAWER_CASH"
            : creditPaymentMode === "BANK_TRANSFER"
            ? "BANK_TRANSFER"
            : "CARD";
        paymentMode = creditPaymentMode;
        supplierInvoiceNum = creditInvoiceRef.trim() || null;
        finalNote = `Supplier Credit Payment (${creditPaymentMode})${finalNote ? ` · ${finalNote}` : ""}`;
      } else if (activeType === "PURCHASE") {
        const advRaw = purchasePaymentMode === "CREDIT" && purchaseAdvanceAmt.trim() ? parseFloat(purchaseAdvanceAmt) : 0;
        if (purchasePaymentMode === "CREDIT" && purchaseAdvanceAmt.trim() && (!Number.isFinite(advRaw) || advRaw < 0 || advRaw > numAmt + 0.001)) {
          setErrorMsg(`Advance Paid Today must be between SAR 0.00 and Total Purchase Amount (SAR ${numAmt.toFixed(2)}).`);
          setSubmitting(false);
          return;
        }
        const purchaseAdvVal = purchasePaymentMode === "CREDIT" ? Math.min(numAmt, Math.max(0, Number(advRaw.toFixed(2)) || 0)) : 0;
        pocketType = "PURCHASE";
        category = purchasePaymentMode === "CREDIT" ? "Credit Purchase" : "Cash Purchase";
        recipientName = purchaseSupplier.trim() || "Supplier Purchase";
        if (purchasePaymentMode === "CREDIT" && purchaseAdvVal > 0) {
          paymentSource = purchaseAdvanceMode === "CASH" ? "DRAWER_CASH" : "BANK_TRANSFER";
          paymentMode = purchaseAdvanceMode;
          finalNote = `Credit Purchase Total SAR ${numAmt.toFixed(2)} · Advance Paid SAR ${purchaseAdvVal.toFixed(2)} (${purchaseAdvanceMode}${purchaseAdvanceMode !== "CASH" ? ` · ${purchaseAdvanceTerminal}` : ""})${finalNote ? ` · ${finalNote}` : ""}`;
        } else {
          paymentSource = purchasePaymentMode === "CREDIT" ? "SUPPLIER_CREDIT" : purchasePaymentMode === "BANK_TRANSFER" ? "BANK_TRANSFER" : "DRAWER_CASH";
          paymentMode = purchasePaymentMode;
        }
        supplierInvoiceNum = purchaseInvoiceRef.trim() || null;
      } else if (activeType === "SALES_BILL") {
        pocketType = "POS_SALE"; // Mapped into pocket
        category = "Sales Invoice";
        recipientName = salesCustomer.trim() || "Retail Customer";
        paymentSource = salesPaymentMode === "CASH" ? "DRAWER_CASH" : "BANK_TRANSFER";
        paymentMode = salesPaymentMode;
        supplierInvoiceNum = salesInvoiceNo.trim() || `W#JB-${Date.now().toString().slice(-6)}`;
        if (salesSeqNo.trim()) {
          finalNote = `Seq #${salesSeqNo.trim()} · ${finalNote}`.trim();
        }
      } else if (activeType === "POS_SWIPE") {
        pocketType = "POS_SALE";
        category = `${posTerminal} · ${posNetwork}`;
        recipientName = "Manual POS Entry";
        paymentSource = posTerminal === "BANK_TRANSFER" ? "BANK_TRANSFER" : "BANK_TRANSFER";
        paymentMode = "CARD";
        supplierInvoiceNum = posSlipNo.trim() || `POS-${Date.now().toString().slice(-6)}`;
      } else if (activeType === "SALES_RETURN") {
        const isWithoutBill = returnBillMode === "WITHOUT_BILL";
        pocketType = "EXPENSE"; // Mapped for outflow ledger
        category = isWithoutBill
          ? `Sales Return Without Bill (${returnRefundMode})`
          : `Sales Return (${returnRefundMode})`;
        recipientName = returnCustomer.trim() || "Customer Return";
        paymentSource = returnRefundMode === "CASH_REFUND" ? "DRAWER_CASH" : "BANK_TRANSFER";
        paymentMode = returnRefundMode === "CASH_REFUND" ? "CASH" : returnRefundMode === "CARD_BANK_REVERSAL" ? "CARD" : "CREDIT";
        supplierInvoiceNum = isWithoutBill
          ? `WB-RET-${Date.now().toString().slice(-6)}`
          : returnInvoiceNo.trim() || `RET-${Date.now().toString().slice(-6)}`;
        finalNote = `${isWithoutBill ? "[Without Bill · Tax 0] " : ""}Return Reason: ${returnReason}${
          !isWithoutBill && returnSalesNo.trim() ? ` · Seq #${returnSalesNo.trim()}` : ""
        }${notes.trim() ? ` · Note: ${notes.trim()}` : ""}`;

        // Also save to dedicated SalesReturnRecord model
        void fetch("/api/sales-returns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientTxnId,
            branch: branchId,
            isWithoutBill,
            taxAmount: isWithoutBill ? 0 : undefined,
            invoiceNo: supplierInvoiceNum,
            salesNo: isWithoutBill ? null : returnSalesNo.trim() || null,
            customerName: returnCustomer.trim() || null,
            returnedAmount: numAmt,
            originalAmount: numAmt,
            refundMode: returnRefundMode,
            reason: returnReason,
            notes: notes.trim() || null,
            returnDate: effectiveDate,
          }),
        });
      }

      // Post to /api/pocket (authoritative real-time sync with mobile PWA)
      const res = await fetch("/api/pocket", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-branch-id": branchId,
          "x-user-is-owner": isOwner ? "true" : "false",
          "x-user-role": currentUserRole,
        },
        body: JSON.stringify({
          clientTxnId,
          branch: branchId,
          type: pocketType,
          amount:
            activeType === "PURCHASE" && purchasePaymentMode === "CREDIT" && (Number(purchaseAdvanceAmt) || 0) > 0
              ? Math.min(numAmt, Math.max(0, Number(purchaseAdvanceAmt) || 0))
              : numAmt,
          category,
          recipientName,
          paymentSource,
          paymentMode,
          terminal:
            activeType === "POS_SWIPE"
              ? posTerminal
              : activeType === "SALES_BILL" && salesPaymentMode === "CARD"
              ? salesTerminal
              : activeType === "PURCHASE" && (purchasePaymentMode === "BANK_TRANSFER" || purchasePaymentMode === "CARD")
              ? purchaseTerminal
              : activeType === "LOAN_IN" && loanInPaymentMode !== "CASH"
              ? loanInTerminal
              : activeType === "CUSTOMER_ADVANCE" && custAdvMode !== "CASH"
              ? custAdvTerminal
              : undefined,
          cardNetwork: activeType === "POS_SWIPE" ? posNetwork : activeType === "SALES_BILL" && salesPaymentMode === "CARD" ? salesNetwork : undefined,
          isManualPos: activeType === "POS_SWIPE",
          supplierInvoiceNum,
          hasBill,
          billPdfUrl,
          billFileName: billFile?.name,
          followUpDate: activeType === "CREDIT_SUPPLIER" ? creditDueDate : purchaseFollowUpDate,
          note: `[Desktop Express] ${finalNote}`,
          date: effectiveDate,
        }),
      });

      // Background upsert to persistent PartyDirectory in Neon PostgreSQL
      if (
        (activeType === "PURCHASE" && purchaseSupplier.trim()) ||
        (activeType === "CREDIT_SUPPLIER" && creditSupplier.trim()) ||
        (activeType === "SALES_BILL" && salesCustomer.trim())
      ) {
        void fetch("/api/parties", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name:
              activeType === "CREDIT_SUPPLIER"
                ? creditSupplier.trim()
                : activeType === "PURCHASE"
                ? purchaseSupplier.trim()
                : salesCustomer.trim(),
            partyType: activeType === "SALES_BILL" ? "CUSTOMER" : "SUPPLIER",
            branch: branchId,
            lastAmount: numAmt,
            lastInvoiceNo: supplierInvoiceNum || undefined,
          }),
        }).catch(() => {});
      }

      if (res.ok) {
        showToast(`⚡ Logged ${activeType.replace("_", " ")}: SAR ${fmt(numAmt)}`);

        // Notify parent register session
        if (onSyncWithRegister) {
          onSyncWithRegister({
            type: activeType,
            payload: {
              clientTxnId,
              amount: numAmt,
              category,
              recipientName,
              customerName: recipientName !== "Express Logger" ? recipientName : undefined,
              paymentMode,
              terminal:
                activeType === "POS_SWIPE"
                  ? posTerminal
                  : activeType === "SALES_BILL" && salesPaymentMode === "CARD"
                  ? salesTerminal
                  : undefined,
              cardNetwork:
                activeType === "POS_SWIPE"
                  ? posNetwork
                  : activeType === "SALES_BILL" && salesPaymentMode === "CARD"
                  ? salesNetwork
                  : undefined,
              source: "EXPRESS_QUICK_LOG",
              invoiceNo: supplierInvoiceNum,
              description:
                activeType === "EXPENSE" && expenseCategory === "Business Commission"
                  ? `Business Commission${
                      supplierInvoiceNum ? ` — Inv #${supplierInvoiceNum}` : ""
                    }${
                      recipientName && recipientName !== "Express Logger"
                        ? ` (${recipientName})`
                        : ""
                    }`
                  : finalNote || category,
              salesNo: activeType === "SALES_BILL" ? salesSeqNo : activeType === "SALES_RETURN" ? returnSalesNo : undefined,
              dueDate: activeType === "CREDIT_SUPPLIER" ? creditDueDate : purchaseFollowUpDate || undefined,
              supplierName: activeType === "CREDIT_SUPPLIER" ? creditSupplier.trim() : activeType === "PURCHASE" ? purchaseSupplier.trim() : undefined,
              time: nowTime,
              hasBill,
              billPdfUrl,
              receiptUrl: billPdfUrl,
              advanceReceived:
                activeType === "SALES_BILL" && salesPaymentMode === "CREDIT_SALE"
                  ? Math.max(0, Number(salesAdvanceAmount) || 0)
                  : 0,
              advancePaymentMode:
                activeType === "SALES_BILL" && salesPaymentMode === "CREDIT_SALE"
                  ? salesAdvanceMode
                  : activeType === "PURCHASE" && purchasePaymentMode === "CREDIT" && (Number(purchaseAdvanceAmt) || 0) > 0
                  ? purchaseAdvanceMode
                  : undefined,
              advancePaid:
                activeType === "PURCHASE" && purchasePaymentMode === "CREDIT"
                  ? Math.min(numAmt, Math.max(0, Number(purchaseAdvanceAmt) || 0))
                  : 0,
              advanceTerminal:
                activeType === "PURCHASE" && purchasePaymentMode === "CREDIT" && purchaseAdvanceMode !== "CASH"
                  ? purchaseAdvanceTerminal
                  : activeType === "PURCHASE" && (purchasePaymentMode === "BANK_TRANSFER" || purchasePaymentMode === "CARD")
                  ? purchaseTerminal
                  : activeType === "LOAN_IN" && loanInPaymentMode !== "CASH"
                  ? loanInTerminal
                  : activeType === "CUSTOMER_ADVANCE" && custAdvMode !== "CASH"
                  ? custAdvTerminal
                  : undefined,
              partyType:
                activeType === "LOAN_IN"
                  ? loanInPartyType
                  : activeType === "EXPENSE" && expenseCategory === "🤝 Loan Out"
                  ? loanPartyType
                  : undefined,
              staffId:
                activeType === "LOAN_IN" && loanInPartyType === "STAFF"
                  ? loanInStaffId || ownerStaffList[0]?.id
                  : activeType === "EXPENSE" && expenseCategory === "🤝 Loan Out" && loanPartyType === "STAFF"
                  ? loanStaffId || ownerStaffList[0]?.id
                  : undefined,
              staffName:
                activeType === "LOAN_IN" && loanInPartyType === "STAFF"
                  ? recipientName
                  : activeType === "EXPENSE" && expenseCategory === "🤝 Loan Out" && loanPartyType === "STAFF"
                  ? recipientName
                  : undefined,
              loanDate:
                activeType === "LOAN_IN"
                  ? loanInDate
                  : activeType === "EXPENSE" && expenseCategory === "🤝 Loan Out"
                  ? loanDate
                  : undefined,
            },
          });
        }

        // Reset ALL fields cleanly (never carry over stale party names)
        setAmount("");
        setNotes("");
        setExpenseCommInvNo("");
        setExpenseCommRecipient("");
        setLoanRecipient("");
        setLoanReturnDate("");
        setLoanSubType("GENERAL");
        setLoanInPartyName("");
        setCustAdvCustomer("");
        const defaultBankAfterReset = getDefaultBankForBranch(branchId);
        setPurchaseTerminal(defaultBankAfterReset);
        setPurchaseAdvanceTerminal(defaultBankAfterReset);
        setLoanInTerminal(defaultBankAfterReset);
        setCustAdvTerminal(defaultBankAfterReset);
        setPosTerminal(defaultBankAfterReset);
        setSalesTerminal(defaultBankAfterReset);
        setSalesAdvanceAmount("");
        setSalesAdvanceMode("CASH");
        setPurchaseSupplier("");
        setPurchaseInvoiceRef("");
        setPurchaseAdvanceAmt("");
        setPurchaseAdvanceMode("CASH");
        setPurchaseFollowUpDate(null);
        setSalesCustomer("");
        setCreditSupplier("");
        setCreditInvoiceRef("");
        setCreditDueDate(addSaudiDays(7));
        setHasBill(false);
        setBillFile(null);
        setBillPdfUrl(null);
        if (activeType === "SALES_BILL") {
          setSalesInvoiceNo("");
          setSalesSeqNo("");
        } else if (activeType === "POS_SWIPE") {
          setPosSlipNo("");
        } else if (activeType === "SALES_RETURN") {
          setReturnInvoiceNo("");
          setReturnSalesNo("");
        }

        // Refresh live activity feed
        void loadFeed();

        // Keep feed scrolled to top and re-focus amount without jumping the outer page
        setTimeout(() => {
          if (feedListRef.current) feedListRef.current.scrollTop = 0;
          amountInputRef.current?.focus({ preventScroll: true });
        }, 30);
      } else {
        const errData = await res.json().catch(() => ({}));
        setErrorMsg(errData.error || "Failed to log entry to server.");
      }
    } catch (err) {
      console.error("Express log error:", err);
      setErrorMsg("Network error. Please check your connection.");
    } finally {
      setSubmitting(false);
    }
  };

  // Undo / Delete entry
  const handleDeleteFeedItem = async (id: string) => {
    const targetItem = activityFeed.find((item) => item.id === id);
    try {
      const res = await fetch(`/api/pocket?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: {
          "x-user-is-owner": isOwner ? "true" : "false",
          "x-user-role": currentUserRole,
        },
      });
      if (res.ok) {
        setActivityFeed((prev) => prev.filter((item) => item.id !== id));
        onDeleteSyncedEntry?.(id, (targetItem as { clientTxnId?: string } | undefined)?.clientTxnId);
        showToast("↩ Entry undone and removed from register.");
      }
    } catch (err) {
      console.error("Delete failed:", err);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto p-4 md:p-6 lg:p-8 w-full gap-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-jct-yellow p-2 text-jct-charcoal shadow-sm">
              <Zap size={22} className="fill-current" />
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-jct-charcoal dark:text-white tracking-tight">
              Express Quick-Log
            </h2>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Rapid, unified data entry for {branchName} · Instant real-time two-way sync with Mobile PWA.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 font-mono">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            Live Sync Active
          </span>
          <button
            type="button"
            onClick={loadFeed}
            disabled={feedLoading}
            className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#111] text-slate-400 hover:text-white transition"
            title="Refresh feed"
          >
            <RefreshCw size={14} className={feedLoading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Main Grid: Form on Left, Live Feed on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Panel: Fast-Entry Form (7 cols) */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0d1211]/95 border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
          {/* Top Transaction Type Switcher */}
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Select Transaction Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-7 gap-1.5">
              <button
                type="button"
                onClick={() => setActiveType("EXPENSE")}
                className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-bold transition-all ${
                  activeType === "EXPENSE"
                    ? "bg-rose-500 text-white border-rose-500 shadow-sm"
                    : "bg-slate-50 dark:bg-[#121212] border-slate-200 dark:border-[#222] text-slate-600 dark:text-slate-300 hover:border-rose-400"
                }`}
              >
                <span className="text-sm">💸</span>
                <span className="mt-1">Expense</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveType("PURCHASE")}
                className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-bold transition-all ${
                  activeType === "PURCHASE"
                    ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                    : "bg-slate-50 dark:bg-[#121212] border-slate-200 dark:border-[#222] text-slate-600 dark:text-slate-300 hover:border-amber-400"
                }`}
              >
                <span className="text-sm">🛒</span>
                <span className="mt-1">Purchase</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveType("SALES_BILL")}
                className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-bold transition-all ${
                  activeType === "SALES_BILL"
                    ? "bg-jct-turquoise text-jct-charcoal border-jct-turquoise shadow-sm font-extrabold"
                    : "bg-slate-50 dark:bg-[#121212] border-slate-200 dark:border-[#222] text-slate-600 dark:text-slate-300 hover:border-jct-turquoise"
                }`}
              >
                <span className="text-sm">🧾</span>
                <span className="mt-1">Sales Bill</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveType("POS_SWIPE")}
                className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-bold transition-all ${
                  activeType === "POS_SWIPE"
                    ? "bg-jct-yellow text-jct-charcoal border-jct-yellow shadow-sm font-extrabold"
                    : "bg-slate-50 dark:bg-[#121212] border-slate-200 dark:border-[#222] text-slate-600 dark:text-slate-300 hover:border-jct-yellow"
                }`}
              >
                <span className="text-sm">💳</span>
                <span className="mt-1">POS Swipe</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveType("CREDIT_SUPPLIER")}
                className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.97] ${
                  activeType === "CREDIT_SUPPLIER"
                    ? "bg-purple-600 text-white border-purple-500 shadow-sm font-extrabold"
                    : "bg-slate-50 dark:bg-[#121212] border-slate-200 dark:border-[#222] text-slate-600 dark:text-slate-300 hover:border-purple-400"
                }`}
              >
                <span className="text-sm">🏢</span>
                <span className="mt-1">Credit Pay</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveType("LOAN_IN")}
                className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.97] ${
                  activeType === "LOAN_IN"
                    ? "bg-[#18d4ce] text-[#041413] border-[#18d4ce] shadow-sm font-extrabold"
                    : "bg-slate-50 dark:bg-[#121212] border-slate-200 dark:border-[#222] text-slate-600 dark:text-slate-300 hover:border-[#18d4ce]"
                }`}
              >
                <span className="text-sm">📥</span>
                <span className="mt-1">Loan In</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveType("CUSTOMER_ADVANCE")}
                className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-bold transition-all active:scale-[0.97] ${
                  activeType === "CUSTOMER_ADVANCE"
                    ? "bg-amber-400 text-slate-950 border-amber-300 shadow-sm font-extrabold"
                    : "bg-slate-50 dark:bg-[#121212] border-slate-200 dark:border-[#222] text-slate-600 dark:text-slate-300 hover:border-amber-400"
                }`}
              >
                <span className="text-sm">🎟️</span>
                <span className="mt-1">Cust. Adv</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Amount Input with High-Contrast Highlighted Display */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Amount (SAR) *
                </label>
                {activeType === "SALES_BILL" && (
                  <button
                    type="button"
                    onClick={handleRoundOffAmount}
                    className="text-[10px] font-bold text-jct-turquoise hover:underline flex items-center gap-1"
                  >
                    ✂️ Auto Round-Off
                  </button>
                )}
              </div>
              <div className="flex items-center overflow-hidden rounded-xl border-2 border-cyan-400/70 focus-within:border-cyan-300 focus-within:ring-4 focus-within:ring-cyan-500/25 bg-[#090d0c] shadow-inner transition">
                <span className="px-3.5 py-3 bg-cyan-500/15 border-r border-cyan-400/30 text-sm font-black tracking-wider text-cyan-300 shrink-0">
                  SAR
                </span>
                <input
                  ref={amountInputRef}
                  type="number"
                  step="0.01"
                  min="0.01"
                  autoComplete="off"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="0.00"
                  className="w-full bg-transparent px-3.5 py-2.5 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>
            </div>

            {/* 1. Contextual Fields: EXPENSE */}
            {activeType === "EXPENSE" && (
              <div className="space-y-3 animate-in fade-in">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Category *
                  </label>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1 bg-slate-50 dark:bg-black rounded-xl border border-slate-200 dark:border-[#222]">
                    {EXPENSE_CATEGORIES.filter((cat) => isOwner || cat !== "Salary").map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setExpenseCategory(cat)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold transition-all ${
                          expenseCategory === cat
                            ? "bg-rose-500 text-white shadow-sm"
                            : "bg-white dark:bg-[#1A1A1A] text-slate-600 dark:text-slate-300 hover:bg-slate-200"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {expenseCategory === "Business Commission" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl border border-amber-400/40 bg-amber-500/10">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 mb-1">
                        Linked Invoice # (Optional)
                      </label>
                      <input
                        type="text"
                        value={expenseCommInvNo}
                        onChange={(e) => setExpenseCommInvNo(e.target.value)}
                        placeholder="e.g. W#JB006597"
                        className="w-full rounded-lg border border-amber-500/40 bg-white dark:bg-black px-3 py-1.5 text-xs font-mono font-bold text-jct-charcoal dark:text-white outline-none focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 mb-1">
                        Customer / Recipient Name
                      </label>
                      <input
                        type="text"
                        value={expenseCommRecipient}
                        onChange={(e) => setExpenseCommRecipient(e.target.value)}
                        placeholder="Customer / Procurement..."
                        className="w-full rounded-lg border border-amber-500/40 bg-white dark:bg-black px-3 py-1.5 text-xs font-semibold text-jct-charcoal dark:text-white outline-none focus:border-amber-400"
                      />
                    </div>
                  </div>
                )}

                {expenseCategory === "🤝 Loan Out" && (
                  <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-3.5 space-y-2.5 animate-fade-slide-up">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                        🤝 Loan Out — Recipient &amp; Sub-Type
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setLoanSubType("GENERAL")}
                          className={`py-1 px-2.5 rounded-lg text-[10px] font-bold border transition ${
                            loanSubType === "GENERAL"
                              ? "bg-indigo-500 text-white border-indigo-400 font-black"
                              : "bg-white/60 dark:bg-black/60 border-indigo-500/30 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          Loan Out (General)
                        </button>
                        <button
                          type="button"
                          onClick={() => setLoanSubType("LOAN_OUT_ADVANCE")}
                          className={`py-1 px-2.5 rounded-lg text-[10px] font-bold border transition ${
                            loanSubType === "LOAN_OUT_ADVANCE"
                              ? "bg-indigo-500 text-white border-indigo-400 font-black"
                              : "bg-white/60 dark:bg-black/60 border-indigo-500/30 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          Loan Out Advance
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {(
                        [
                          ["STAFF", "👤 Staff Member"],
                          ["SUPPLIER", "📦 Supplier"],
                          ["CUSTOMER", "🧾 Sale / Customer"],
                          ["GENERAL", "📋 General / Other"],
                        ] as const
                      ).map(([pt, lbl]) => (
                        <button
                          key={pt}
                          type="button"
                          onClick={() => setLoanPartyType(pt)}
                          className={`rounded-lg px-2 py-1.5 text-[10px] font-bold border transition ${
                            loanPartyType === pt
                              ? "bg-amber-400 text-slate-950 border-amber-300 font-black"
                              : "bg-white/60 dark:bg-[#090d0c] border-indigo-500/30 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    {loanPartyType === "STAFF" ? (() => {
                      const filteredStaff = ownerStaffList.filter((st) =>
                        !loanStaffSearch.trim() ||
                        st.name.toLowerCase().includes(loanStaffSearch.trim().toLowerCase()) ||
                        (st.role || "").toLowerCase().includes(loanStaffSearch.trim().toLowerCase())
                      );
                      const activeStaffId = loanStaffId || filteredStaff[0]?.id || ownerStaffList[0]?.id || "";
                      const activeStaffObj = ownerStaffList.find((s) => s.id === activeStaffId) || null;
                      const staffBal = activeStaffObj
                        ? computeStaffAdvanceBalance(activeStaffObj.payrollLogs || []).netAdvanceBalance
                        : 0;
                      return (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                              Owner Staff Roster
                            </span>
                            {activeStaffObj && (
                              <span className="rounded-full bg-amber-500/15 border border-amber-500/40 px-2 py-0.5 text-[10px] font-mono font-black text-amber-700 dark:text-amber-300">
                                Advance Due: SAR {staffBal.toFixed(2)}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={loanStaffSearch}
                              onChange={(e) => setLoanStaffSearch(e.target.value)}
                              placeholder="Search staff..."
                              className="rounded-lg border border-indigo-500/40 bg-white dark:bg-[#090d0c] px-2.5 py-1.5 text-xs font-medium text-jct-charcoal dark:text-white outline-none"
                            />
                            <select
                              value={activeStaffId}
                              onChange={(e) => setLoanStaffId(e.target.value)}
                              className="sm:col-span-2 rounded-lg border border-indigo-500/40 bg-white dark:bg-[#090d0c] px-2.5 py-1.5 text-xs font-bold text-jct-charcoal dark:text-white outline-none"
                            >
                              {filteredStaff.map((st) => {
                                const bal = computeStaffAdvanceBalance(st.payrollLogs || []).netAdvanceBalance;
                                return (
                                  <option key={st.id} value={st.id}>
                                    {st.name} {st.role ? `(${st.role})` : ""} · Bal: SAR {bal.toFixed(2)}
                                  </option>
                                );
                              })}
                            </select>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 mb-1">
                                Date Given
                              </label>
                              <input
                                type="text"
                                value={loanDate}
                                onChange={(e) => setLoanDate(e.target.value)}
                                className="w-full rounded-lg border border-indigo-500/40 bg-white dark:bg-[#090d0c] px-2.5 py-1.5 text-xs font-mono font-semibold text-jct-charcoal dark:text-white outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 mb-1">
                                Expected Return Date (Optional)
                              </label>
                              <input
                                type="date"
                                value={loanReturnDate}
                                onChange={(e) => setLoanReturnDate(e.target.value)}
                                className="w-full rounded-lg border border-indigo-500/40 bg-white dark:bg-[#090d0c] px-2.5 py-1.5 text-xs font-semibold text-jct-charcoal dark:text-white outline-none"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })() : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 mb-1">
                            Recipient / Party Name *
                          </label>
                          <input
                            type="text"
                            value={loanRecipient}
                            onChange={(e) => setLoanRecipient(e.target.value)}
                            placeholder="Enter recipient / party name..."
                            className="w-full rounded-lg border border-indigo-500/40 bg-white dark:bg-black px-3 py-1.5 text-xs font-semibold text-jct-charcoal dark:text-white outline-none focus:border-indigo-400"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 mb-1">
                            Expected Return Date (Optional)
                          </label>
                          <input
                            type="date"
                            value={loanReturnDate}
                            onChange={(e) => setLoanReturnDate(e.target.value)}
                            className="w-full rounded-lg border border-indigo-500/40 bg-white dark:bg-black px-3 py-1.5 text-xs font-semibold text-jct-charcoal dark:text-white outline-none focus:border-indigo-400"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Mode of Payment
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(["CASH", "CARD", "BANK_TRANSFER"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setExpensePaymentMode(mode)}
                        className={`py-2 rounded-xl text-xs font-bold border text-center transition ${
                          expensePaymentMode === mode
                            ? "bg-jct-turquoise text-jct-charcoal border-jct-turquoise font-black"
                            : "bg-slate-50 dark:bg-[#111] border-slate-200 dark:border-[#222] text-slate-400"
                        }`}
                      >
                        {mode === "CASH" ? "💵 Cash" : mode === "CARD" ? "💳 Card" : "🏦 Bank"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 2. Contextual Fields: PURCHASE */}
            {activeType === "PURCHASE" && (
              <div className="space-y-3 animate-in fade-in">
                <PartyDropdownSelector
                  label="Supplier / Creditor *"
                  partyType="SUPPLIER"
                  filterRole="SUPPLIER"
                  branch={branchId}
                  value={purchaseSupplier}
                  onChange={(val) => setPurchaseSupplier(val)}
                  liveParties={unifiedPartyDirectory}
                  extraParties={["Jotun", "Hempel", "Sigma"]}
                  placeholder="Select or enter supplier / party name..."
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Supplier Invoice No.
                    </label>
                    <input
                      type="text"
                      value={purchaseInvoiceRef}
                      onChange={(e) => setPurchaseInvoiceRef(e.target.value)}
                      placeholder="e.g. INV-98745"
                      className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-mono font-bold text-white outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Payment Mode
                    </label>
                    <select
                      value={purchasePaymentMode}
                      onChange={(e) => setPurchasePaymentMode(e.target.value as any)}
                      className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3 py-2 text-xs font-bold text-white outline-none focus:border-amber-500"
                    >
                      <option value="CASH">Cash Purchase</option>
                      <option value="CARD">Card Purchase</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="CREDIT">Credit / Pay Later</option>
                    </select>
                  </div>
                </div>

                {(purchasePaymentMode === "BANK_TRANSFER" || purchasePaymentMode === "CARD") && (
                  <div className="rounded-xl border border-[#18d4ce]/40 bg-[#090d0c]/85 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-[#18d4ce]">
                        🏦 Bank Account *
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        Default: {getDefaultBankForBranch(branchId)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["SNB", "SNB"],
                          ["SAB", "SAB"],
                          ["AL_RAJHI", "Al Rajhi"],
                        ] as const
                      ).map(([bk, bl]) => (
                        <button
                          key={bk}
                          type="button"
                          onClick={() => setPurchaseTerminal(bk)}
                          className={`rounded-lg px-3 py-2 text-xs font-bold border transition ${
                            purchaseTerminal === bk
                              ? "bg-[#18d4ce] text-[#041413] border-[#18d4ce] font-black"
                              : "bg-black/40 border-white/15 text-slate-300 hover:border-[#18d4ce]/50"
                          }`}
                        >
                          {bl}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {purchasePaymentMode === "CREDIT" && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-2">
                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-[11px] font-bold text-amber-700 dark:text-amber-300 space-y-2">
                      <div>
                        ⏳ Supplier Credit Purchase — Only any optional Advance Paid Today is deducted from today&apos;s drawer/bank; remaining balance syncs to Supplier Hub.
                      </div>
                      <div className="rounded-lg border border-amber-500/30 bg-black/30 p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                            Advance Paid Today (Optional)
                          </span>
                          {(() => {
                            const tot = parseFloat(amount || "0") || 0;
                            const adv = parseFloat(purchaseAdvanceAmt || "0") || 0;
                            if (tot > 0 && adv > 0 && adv <= tot) {
                              return (
                                <span className="text-[10px] font-mono font-bold text-emerald-300">
                                  Balance Due Later: SAR {(tot - adv).toFixed(2)}
                                </span>
                              );
                            }
                            return null;
                          })()}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={purchaseAdvanceAmt}
                            onChange={(e) => setPurchaseAdvanceAmt(e.target.value)}
                            placeholder="Advance SAR (optional)"
                            className="w-full rounded-lg border border-amber-500/40 bg-[#090d0c] px-2.5 py-1.5 text-xs font-bold tabular-nums text-white focus:border-amber-400 focus:outline-none"
                          />
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                ["CASH", "💵 Cash"],
                                ["BANK_TRANSFER", "🏦 Bank"],
                                ["CARD", "💳 Card"],
                              ] as const
                            ).map(([m, lbl]) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setPurchaseAdvanceMode(m)}
                                className={`rounded-lg px-2 py-1 text-[10px] font-bold border transition ${
                                  purchaseAdvanceMode === m
                                    ? "bg-amber-400 text-slate-950 border-amber-300 font-black"
                                    : "bg-black/40 border-white/15 text-slate-300"
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                        {(purchaseAdvanceMode === "BANK_TRANSFER" || purchaseAdvanceMode === "CARD") &&
                          (parseFloat(purchaseAdvanceAmt || "0") || 0) > 0 && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold text-slate-300">Terminal:</span>
                              {(["SNB", "SAB", "AL_RAJHI"] as const).map((t) => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => setPurchaseAdvanceTerminal(t)}
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold border transition ${
                                    purchaseAdvanceTerminal === t
                                      ? "bg-cyan-500/25 text-cyan-300 border-cyan-400"
                                      : "border-white/15 text-slate-400"
                                  }`}
                                >
                                  {t.replace("_", " ")}
                                </button>
                              ))}
                            </div>
                          )}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-500 block">
                      Quick Follow-Up Due Date:
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setPurchaseFollowUpDate(addSaudiDays(3))}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition ${
                          purchaseFollowUpDate === addSaudiDays(3)
                            ? "bg-amber-500 text-black border-amber-500"
                            : "bg-black/40 border-amber-500/40 text-amber-300"
                        }`}
                      >
                        +3 Days
                      </button>
                      <button
                        type="button"
                        onClick={() => setPurchaseFollowUpDate(addSaudiDays(7))}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition ${
                          purchaseFollowUpDate === addSaudiDays(7)
                            ? "bg-amber-500 text-black border-amber-500"
                            : "bg-black/40 border-amber-500/40 text-amber-300"
                        }`}
                      >
                        +1 Week
                      </button>
                      <button
                        type="button"
                        onClick={() => setPurchaseFollowUpDate(addSaudiDays(14))}
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition ${
                          purchaseFollowUpDate === addSaudiDays(14)
                            ? "bg-amber-500 text-black border-amber-500"
                            : "bg-black/40 border-amber-500/40 text-amber-300"
                        }`}
                      >
                        +2 Weeks
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. Contextual Fields: SALES BILL */}
            {activeType === "SALES_BILL" && (
              <div className="space-y-3 animate-in fade-in">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Invoice No. (W#JB...)
                    </label>
                    <input
                      type="text"
                      value={salesInvoiceNo}
                      onChange={(e) => setSalesInvoiceNo(e.target.value)}
                      placeholder="e.g. W#JB006597"
                      className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-mono font-bold text-jct-turquoise outline-none focus:border-jct-turquoise"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Sales / Seq No. (#...)
                    </label>
                    <input
                      type="text"
                      value={salesSeqNo}
                      onChange={(e) => setSalesSeqNo(e.target.value)}
                      placeholder="e.g. #40759"
                      className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-mono font-bold text-white outline-none focus:border-jct-turquoise"
                    />
                  </div>
                </div>

                <PartyDropdownSelector
                  label="Customer / Buyer"
                  partyType="CUSTOMER"
                  filterRole="CUSTOMER"
                  branch={branchId}
                  value={salesCustomer}
                  onChange={(val) => setSalesCustomer(val)}
                  liveParties={unifiedPartyDirectory}
                  placeholder="Select or enter customer name..."
                />

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Payment Method
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(["CASH", "CARD", "SPLIT", "CREDIT_SALE"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setSalesPaymentMode(mode)}
                        className={`py-2 rounded-xl text-xs font-bold border text-center transition active:scale-[0.97] ${
                          salesPaymentMode === mode
                            ? "bg-jct-turquoise text-jct-charcoal border-jct-turquoise font-black"
                            : "bg-slate-50 dark:bg-[#111] border-slate-200 dark:border-[#222] text-slate-400"
                        }`}
                      >
                        {mode === "CASH" ? "💵 Cash" : mode === "CARD" ? "💳 Card" : mode === "SPLIT" ? "⚡ Split" : "📝 Credit"}
                      </button>
                    ))}
                  </div>
                  {salesPaymentMode === "CREDIT_SALE" && (
                    <div className="mt-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2.5 animate-fade-slide-up">
                      <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        ⏳ Credit / Pay-Later Sale — Routes to Credit Radar (auto-deducts any Advance received today)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 mb-1">
                            Advance Received Now (SAR)
                          </label>
                          <div className="flex items-center overflow-hidden rounded-xl border-2 border-cyan-400/70 focus-within:border-cyan-300 bg-[#090d0c]">
                            <span className="px-2.5 py-1.5 bg-cyan-500/15 border-r border-cyan-400/30 text-[10px] font-black text-cyan-300">
                              SAR
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={salesAdvanceAmount}
                              onChange={(e) => setSalesAdvanceAmount(e.target.value)}
                              placeholder="0.00"
                              className="w-full bg-transparent px-2.5 py-1.5 text-sm font-bold text-white outline-none"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 mb-1">
                            Advance Payment Mode
                          </label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                ["CASH", "💵 Cash"],
                                ["BANK_TRANSFER", "🏦 Bank"],
                                ["CARD", "💳 Card"],
                              ] as const
                            ).map(([m, lbl]) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => setSalesAdvanceMode(m)}
                                className={`py-1.5 rounded-lg text-[10px] font-bold border transition ${
                                  salesAdvanceMode === m
                                    ? "bg-emerald-500 text-slate-950 border-emerald-400 font-black"
                                    : "bg-white/60 dark:bg-black/60 border-amber-500/30 text-slate-600 dark:text-slate-300"
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                      {Number(amount) > 0 && (
                        <div className="flex items-center justify-between text-[11px] font-mono font-bold pt-1 border-t border-amber-500/20">
                          <span className="text-slate-600 dark:text-slate-300">
                            Net Remaining to Credit Radar:
                          </span>
                          <span className="text-emerald-700 dark:text-emerald-300 font-black">
                            SAR {fmt(Math.max(0, (Number(amount) || 0) - (Number(salesAdvanceAmount) || 0)))}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 3B. Contextual Fields: CREDIT PURCHASE PAYMENT (Actual Supplier Debt Payment) */}
            {activeType === "CREDIT_SUPPLIER" && (
              <div className="space-y-3 animate-fade-slide-up">
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  💸 Supplier Debt Payment — Deducts from Cash/Bank &amp; Reduces Open Credit Purchases (FIFO)
                </div>

                <PartyDropdownSelector
                  label="Supplier / Creditor *"
                  partyType="SUPPLIER"
                  filterRole="SUPPLIER"
                  branch={branchId}
                  value={creditSupplier}
                  onChange={(val) => setCreditSupplier(val)}
                  liveParties={unifiedPartyDirectory}
                  extraParties={["Jotun", "Hempel", "Sigma"]}
                  placeholder="Select or type Supplier / Company name..."
                  required
                />

                {(() => {
                  const cleanQuery = creditSupplier.trim().toLowerCase();
                  if (!cleanQuery) return null;
                  const matchedBills = supplierBills.filter(
                    (b) =>
                      b.category === "Credit Purchase" &&
                      b.amount > 0 &&
                      b.paymentMode !== "SETTLED" &&
                      (b.supplierName.toLowerCase().includes(cleanQuery) ||
                        cleanQuery.includes(b.supplierName.toLowerCase()))
                  );
                  const openBalance = matchedBills.reduce(
                    (sum, b) => sum + (Number(b.amount) || 0),
                    0
                  );
                  const grossBillTotal = matchedBills.reduce(
                    (sum, b) => sum + (Number(b.originalAmount ?? b.amount) || 0),
                    0
                  );
                  const billPriorAdv = Math.max(0, Number((grossBillTotal - openBalance).toFixed(2)));
                  const activeSupAdv = advances
                    .filter(
                      (a) =>
                        a.direction === "SUPPLIER_ADVANCE_OUT" &&
                        a.status === "ACTIVE" &&
                        a.remainingBalance > 0 &&
                        (a.partyName.trim().toLowerCase().includes(cleanQuery) ||
                          cleanQuery.includes(a.partyName.trim().toLowerCase()))
                    )
                    .reduce((sum, a) => sum + (Number(a.remainingBalance) || 0), 0);
                  const totalAdvAlreadyPaid = Number((billPriorAdv + activeSupAdv).toFixed(2));
                  const netRemainingDue = Math.max(
                    0,
                    Number((openBalance - activeSupAdv).toFixed(2))
                  );
                  if (openBalance <= 0 && activeSupAdv <= 0) return null;
                  return (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-amber-800 dark:text-amber-300">
                          Supplier Balance &amp; Advance Auto-Detection ({creditSupplier.trim()})
                        </span>
                        {netRemainingDue > 0 && (
                          <button
                            type="button"
                            onClick={() => setAmount(String(netRemainingDue))}
                            className="rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-black px-2.5 py-1 text-[11px] transition active:scale-[0.97]"
                          >
                            Use Net Due (SAR {fmt(netRemainingDue)})
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1 border-t border-amber-500/20">
                        <div>
                          <div className="text-[10px] font-bold uppercase text-amber-700/80 dark:text-amber-300/80">
                            Total Credit Bill(s)
                          </div>
                          <div className="font-mono font-black text-slate-900 dark:text-white">
                            SAR {fmt(grossBillTotal)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-amber-700/80 dark:text-amber-300/80">
                            Advance Already Paid
                          </div>
                          <div className="font-mono font-black text-amber-700 dark:text-amber-300">
                            -SAR {fmt(totalAdvAlreadyPaid)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                            Net Remaining Due
                          </div>
                          <div className="font-mono font-black text-emerald-700 dark:text-emerald-300">
                            SAR {fmt(netRemainingDue)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Mode of Payment *
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ["CASH", "💵 Cash Drawer"],
                        ["BANK_TRANSFER", "🏦 Bank Transfer"],
                        ["CARD", "💳 Card"],
                      ] as const
                    ).map(([m, lbl]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setCreditPaymentMode(m)}
                        className={`rounded-xl px-2.5 py-2 text-xs font-bold border transition active:scale-[0.97] ${
                          creditPaymentMode === m
                            ? "bg-emerald-500 text-slate-950 border-emerald-400 font-black shadow-sm"
                            : "bg-slate-50 dark:bg-[#111] border-slate-200 dark:border-[#222] text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Payment Due Date *
                  </label>
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    {[
                      { label: "+3 Days", days: 3 },
                      { label: "+7 Days", days: 7 },
                      { label: "+15 Days", days: 15 },
                      { label: "+30 Days", days: 30 },
                    ].map((opt) => {
                      const target = addSaudiDays(opt.days);
                      const isSel = creditDueDate === target;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => setCreditDueDate(target)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold border transition active:scale-[0.97] ${
                            isSel
                              ? "bg-purple-500 text-white border-purple-400 shadow-sm"
                              : "bg-slate-50 dark:bg-black/40 border-purple-500/40 text-purple-600 dark:text-purple-300"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <input
                    type="date"
                    required
                    value={creditDueDate}
                    onChange={(e) => setCreditDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-mono font-bold text-jct-charcoal dark:text-white outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Invoice / Bill Ref No. (Optional)
                  </label>
                  <input
                    type="text"
                    value={creditInvoiceRef}
                    onChange={(e) => setCreditInvoiceRef(e.target.value)}
                    placeholder="e.g. INV-0992"
                    className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-mono font-bold text-jct-charcoal dark:text-white outline-none focus:border-purple-500"
                  />
                </div>
              </div>
            )}

            {/* 3C. Contextual Fields: LOAN IN (Repayment / Staff Loan Recovery) */}
            {activeType === "LOAN_IN" && (
              <div className="space-y-3 rounded-xl border border-[#18d4ce]/40 bg-[#18d4ce]/5 p-4 animate-in fade-in">
                <div className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-[#18d4ce]">
                  📥 Loan In — Involved Party Type
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      ["STAFF", "👤 Staff Member"],
                      ["SUPPLIER", "📦 Supplier"],
                      ["CUSTOMER", "🧾 Sale / Customer"],
                      ["GENERAL", "📋 General / Other"],
                    ] as const
                  ).map(([pt, lbl]) => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => setLoanInPartyType(pt)}
                      className={`rounded-lg px-2 py-1.5 text-[10px] font-bold border transition ${
                        loanInPartyType === pt
                          ? "bg-[#18d4ce] text-[#041413] border-[#18d4ce] font-black"
                          : "bg-white/60 dark:bg-[#090d0c] border-white/15 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {loanInPartyType === "STAFF" ? (() => {
                  const filteredStaff = ownerStaffList.filter((st) =>
                    !loanInStaffSearch.trim() ||
                    st.name.toLowerCase().includes(loanInStaffSearch.trim().toLowerCase()) ||
                    (st.role || "").toLowerCase().includes(loanInStaffSearch.trim().toLowerCase())
                  );
                  const activeStaffId = loanInStaffId || filteredStaff[0]?.id || ownerStaffList[0]?.id || "";
                  const activeStaffObj = ownerStaffList.find((s) => s.id === activeStaffId) || null;
                  const staffBal = activeStaffObj
                    ? computeStaffAdvanceBalance(activeStaffObj.payrollLogs || []).netAdvanceBalance
                    : 0;
                  return (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                          Owner Staff Roster
                        </span>
                        {activeStaffObj && (
                          <div className="flex items-center gap-2">
                            <span className="rounded-full bg-amber-500/15 border border-amber-500/40 px-2.5 py-0.5 text-[10px] font-mono font-black text-amber-700 dark:text-amber-300">
                              Outstanding: SAR {staffBal.toFixed(2)}
                            </span>
                            {staffBal > 0 && (
                              <button
                                type="button"
                                onClick={() => setAmount(String(staffBal))}
                                className="rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 px-2 py-0.5 text-[10px] font-black"
                              >
                                ⚡ Full Balance
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={loanInStaffSearch}
                          onChange={(e) => setLoanInStaffSearch(e.target.value)}
                          placeholder="Search staff..."
                          className="rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#090d0c] px-2.5 py-1.5 text-xs text-jct-charcoal dark:text-white outline-none"
                        />
                        <select
                          value={activeStaffId}
                          onChange={(e) => setLoanInStaffId(e.target.value)}
                          className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#090d0c] px-2.5 py-1.5 text-xs font-bold text-jct-charcoal dark:text-white outline-none"
                        >
                          {filteredStaff.map((st) => {
                            const bal = computeStaffAdvanceBalance(st.payrollLogs || []).netAdvanceBalance;
                            return (
                              <option key={st.id} value={st.id}>
                                {st.name} {st.role ? `(${st.role})` : ""} · Bal: SAR {bal.toFixed(2)}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    </div>
                  );
                })() : (
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Party / Source Name *
                    </label>
                    <input
                      type="text"
                      value={loanInPartyName}
                      onChange={(e) => setLoanInPartyName(e.target.value)}
                      placeholder="Enter Supplier, Customer, or Party name..."
                      className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-white dark:bg-[#090d0c] px-3 py-2 text-xs font-semibold text-jct-charcoal dark:text-white outline-none"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Repayment Date
                    </label>
                    <input
                      type="text"
                      value={loanInDate}
                      onChange={(e) => setLoanInDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#090d0c] px-2.5 py-1.5 text-xs font-mono font-semibold text-jct-charcoal dark:text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Payment Mode
                    </label>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          ["CASH", "💵 Cash"],
                          ["BANK_TRANSFER", "🏦 Bank"],
                          ["CARD", "💳 Card"],
                        ] as const
                      ).map(([m, lbl]) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setLoanInPaymentMode(m)}
                          className={`rounded-lg px-2 py-1.5 text-[10px] font-bold border transition ${
                            loanInPaymentMode === m
                              ? "bg-[#18d4ce] text-[#041413] border-[#18d4ce] font-black"
                              : "bg-white/60 dark:bg-[#090d0c] border-white/15 text-slate-600 dark:text-slate-300"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {loanInPaymentMode !== "CASH" && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-slate-400">Bank / POS Terminal:</span>
                    {(["SNB", "SAB", "AL_RAJHI"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setLoanInTerminal(t)}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold border transition ${
                          loanInTerminal === t
                            ? "bg-cyan-500/25 text-cyan-300 border-cyan-400"
                            : "border-white/15 text-slate-400"
                        }`}
                      >
                        {t.replace("_", " ")}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 3D. Contextual Fields: UNINVOICED CUSTOMER ADVANCE */}
            {activeType === "CUSTOMER_ADVANCE" && (
              <div className="space-y-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 animate-in fade-in">
                <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                  🎟️ Customer Advance (No Invoice Yet)
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300 mb-1">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    value={custAdvCustomer}
                    onChange={(e) => setCustAdvCustomer(e.target.value)}
                    placeholder="Enter customer / contractor name..."
                    className="w-full rounded-xl border border-amber-400/40 bg-[#090d0c] px-3 py-2 text-xs font-semibold text-white outline-none focus:border-amber-300"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-300 mb-1">
                    Payment Mode
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ["CASH", "💵 Cash"],
                        ["BANK_TRANSFER", "🏦 Bank Transfer"],
                        ["CARD", "💳 Card"],
                      ] as const
                    ).map(([m, lbl]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setCustAdvMode(m)}
                        className={`rounded-lg px-2.5 py-2 text-xs font-bold border transition ${
                          custAdvMode === m
                            ? "bg-amber-400 text-slate-950 border-amber-300 font-black"
                            : "bg-black/40 border-white/15 text-slate-300"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
                {custAdvMode !== "CASH" && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-slate-300">Bank Account:</span>
                    {(["SNB", "SAB", "AL_RAJHI"] as const).map((bk) => (
                      <button
                        key={bk}
                        type="button"
                        onClick={() => setCustAdvTerminal(bk)}
                        className={`rounded-md px-2.5 py-1 text-[10px] font-bold border transition ${
                          custAdvTerminal === bk
                            ? "bg-[#18d4ce] text-[#041413] border-[#18d4ce] font-black"
                            : "border-white/15 text-slate-300"
                        }`}
                      >
                        {bk === "AL_RAJHI" ? "Al Rajhi" : bk}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 4. Contextual Fields: POS SWIPE */}
            {activeType === "POS_SWIPE" && (
              <div className="space-y-3 animate-in fade-in">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Bank / Terminal
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {TERMINALS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setPosTerminal(t.id)}
                        className={`py-2 rounded-xl text-xs font-extrabold border transition ${
                          posTerminal === t.id
                            ? "bg-jct-turquoise text-jct-charcoal border-jct-turquoise"
                            : "bg-slate-50 dark:bg-[#111] border-slate-200 dark:border-[#222] text-slate-400"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Card Network
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {NETWORKS.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => setPosNetwork(n.id)}
                        className={`py-2 rounded-xl text-xs font-extrabold border transition ${
                          posNetwork === n.id
                            ? "bg-jct-yellow text-jct-charcoal border-jct-yellow"
                            : "bg-slate-50 dark:bg-[#111] border-slate-200 dark:border-[#222] text-slate-400"
                        }`}
                      >
                        {n.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Card Slip / RRN No. (Optional)
                  </label>
                  <input
                    type="text"
                    value={posSlipNo}
                    onChange={(e) => setPosSlipNo(e.target.value)}
                    placeholder="Slip / RRN / Ref (Optional)"
                    className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-mono font-bold text-white outline-none focus:border-jct-yellow"
                  />
                </div>
              </div>
            )}

            {/* 5. Contextual Fields: SALES RETURN */}
            {activeType === "SALES_RETURN" && (
              <div className="space-y-3 animate-in fade-in">
                {/* Two-Pill Mode Toggle: With Bill vs Without Bill */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReturnBillMode("WITH_BILL")}
                    className={`rounded-xl px-3 py-2 text-xs font-bold border transition ${
                      returnBillMode === "WITH_BILL"
                        ? "bg-rose-500 text-white border-rose-500 font-black"
                        : "bg-slate-50 dark:bg-[#111] border-slate-200 dark:border-[#222] text-slate-500 dark:text-slate-300"
                    }`}
                  >
                    🧾 With Bill / Tax Invoice
                  </button>
                  <button
                    type="button"
                    onClick={() => setReturnBillMode("WITHOUT_BILL")}
                    className={`rounded-xl px-3 py-2 text-xs font-bold border transition ${
                      returnBillMode === "WITHOUT_BILL"
                        ? "bg-amber-500 text-slate-950 border-amber-400 font-black"
                        : "bg-slate-50 dark:bg-[#111] border-slate-200 dark:border-[#222] text-slate-500 dark:text-slate-300"
                    }`}
                  >
                    💸 Without Bill (Direct Refund)
                  </button>
                </div>

                {returnBillMode === "WITH_BILL" ? (
                <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Invoice No. (Search Today &amp; Past) *
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={returnInvoiceNo}
                      onChange={(e) => void runReturnInvoiceSearch(e.target.value)}
                      onFocus={() => {
                        if (returnSearchResults.length > 0) setShowReturnDropdown(true);
                      }}
                      placeholder="Search Inv #, Customer, or SAR..."
                      className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-mono font-bold text-rose-400 outline-none focus:border-rose-500"
                    />
                    {showReturnDropdown && returnSearchResults.length > 0 && (
                      <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#0D0D0D] shadow-xl">
                        {returnSearchResults.map((cand) => (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => {
                              setReturnInvoiceNo(cand.invoiceNo);
                              if (cand.salesNo) setReturnSalesNo(cand.salesNo);
                              if (cand.customerName && cand.customerName !== "Customer") {
                                setReturnCustomer(cand.customerName);
                              }
                              setAmount(String(cand.amount));
                              setShowReturnDropdown(false);
                            }}
                            className="w-full px-3 py-2 text-left text-xs hover:bg-rose-500/10 border-b border-slate-100 dark:border-white/5 last:border-0 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${cand.source === "TODAY" ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300" : "bg-slate-500/20 text-slate-500 dark:text-slate-300"}`}>
                                  {cand.source === "TODAY" ? "TODAY" : cand.date}
                                </span>
                                <span className="font-mono font-bold text-rose-500">{cand.invoiceNo}</span>
                                <span className="text-[10px] text-slate-400">({cand.paymentMode})</span>
                              </div>
                              <div className="truncate text-[11px] text-slate-600 dark:text-slate-300">{cand.customerName}</div>
                            </div>
                            <span className="font-mono font-black text-jct-charcoal dark:text-white shrink-0">
                              SAR {fmt(cand.amount)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Sales / Seq No. (#...)
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={returnSalesNo}
                      onChange={(e) => setReturnSalesNo(e.target.value)}
                      placeholder="e.g. #40759"
                      className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-mono font-bold text-white outline-none focus:border-rose-500"
                    />
                  </div>
                </div>
                </div>
                ) : (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    💸 Direct Payment Refund Only — No tax invoice / bill number required (`taxAmount: 0`). Deducts cleanly from Cash Drawer or Bank/Card.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Customer Name
                    </label>
                    <input
                      type="text"
                      value={returnCustomer}
                      onChange={(e) => setReturnCustomer(e.target.value)}
                      placeholder="Customer Name..."
                      className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-semibold text-white outline-none focus:border-rose-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Return Reason
                    </label>
                    <select
                      value={returnReason}
                      onChange={(e) => setReturnReason(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3 py-2 text-xs font-semibold text-white outline-none focus:border-rose-500"
                    >
                      {RETURN_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Refund Mode
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setReturnRefundMode("CASH_REFUND")}
                      className={`py-2 rounded-xl text-xs font-bold border transition ${
                        returnRefundMode === "CASH_REFUND"
                          ? "bg-rose-500 text-white border-rose-500"
                          : "bg-slate-50 dark:bg-[#111] border-slate-200 dark:border-[#222] text-slate-400"
                      }`}
                    >
                      💵 Cash Refund
                    </button>
                    <button
                      type="button"
                      onClick={() => setReturnRefundMode("CARD_BANK_REVERSAL")}
                      className={`py-2 rounded-xl text-xs font-bold border transition ${
                        returnRefundMode === "CARD_BANK_REVERSAL"
                          ? "bg-rose-500 text-white border-rose-500"
                          : "bg-slate-50 dark:bg-[#111] border-slate-200 dark:border-[#222] text-slate-400"
                      }`}
                    >
                      💳 Card Reversal
                    </button>
                    <button
                      type="button"
                      onClick={() => setReturnRefundMode("CREDIT_NOTE")}
                      className={`py-2 rounded-xl text-xs font-bold border transition ${
                        returnRefundMode === "CREDIT_NOTE"
                          ? "bg-rose-500 text-white border-rose-500"
                          : "bg-slate-50 dark:bg-[#111] border-slate-200 dark:border-[#222] text-slate-400"
                      }`}
                    >
                      📝 Credit Note
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Description & Bill Attachment */}
            <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/[0.08]">
              <div className="flex items-center justify-between">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  DESCRIPTION / AUDIT NOTES (Optional)
                </label>
                <label className="cursor-pointer text-[11px] font-bold text-jct-turquoise hover:underline flex items-center gap-1">
                  <Upload size={12} />
                  <span>{uploadingFile ? "Uploading..." : billPdfUrl ? "✓ Bill Attached" : "Attach Bill/Photo (Optional)"}</span>
                  <input type="file" accept="image/*,application/pdf" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>
              <input
                type="text"
                autoComplete="off"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Remarks / Item detail / Customer reference..."
                className="w-full rounded-xl border border-slate-300 dark:border-[#222] bg-slate-50 dark:bg-black px-3.5 py-2 text-xs font-semibold text-jct-charcoal dark:text-white outline-none focus:border-jct-turquoise"
              />
            </div>

            {errorMsg && (
              <div className="flex items-center gap-2 rounded-xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-500 font-semibold">
                <AlertCircle size={15} className="shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {toastMsg && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 p-3 text-xs text-emerald-400 font-semibold animate-in fade-in">
                <Check size={15} className="shrink-0" />
                <span>{toastMsg}</span>
              </div>
            )}

            {/* Submit Action */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-jct-turquoise hover:brightness-95 disabled:opacity-60 text-jct-charcoal font-black py-3 text-sm shadow-md transition"
              >
                <Zap size={16} className="fill-current" />
                <span>{submitting ? "Logging & Syncing..." : `⚡ Express Log ${activeType.replace("_", " ")}`}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right Panel: Live Branch Activity Stream (5 cols) */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0d1211]/95 border border-slate-200 dark:border-white/[0.08] rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/[0.08] pb-3">
            <div>
              <h3 className="text-sm font-extrabold text-jct-charcoal dark:text-white flex items-center gap-2 flex-wrap">
                <span>Today&apos;s Live Branch Feed</span>
                <span className="rounded-md bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-cyan-700 dark:text-cyan-300">
                  {formattedFeedDatePill}
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">Desktop &amp; Mobile PWA entries synced in real time (Saudi AST daily reset)</p>
            </div>
            <span className="rounded-full bg-slate-100 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 px-2.5 py-0.5 text-[10px] font-mono font-bold text-jct-turquoise">
              {activityFeed.length} logged
            </span>
          </div>

          <div ref={feedListRef} className="space-y-2 max-h-[580px] overflow-y-auto pr-1">
            {activityFeed.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                <Receipt size={28} className="mx-auto text-slate-600 mb-2 opacity-50" />
                <p>No transactions logged yet today.</p>
                <p className="text-[10px] text-slate-600 mt-1">Entries logged here or in /owner-pocket show up live.</p>
              </div>
            ) : (
              activityFeed.map((item) => {
                const isMobile = (item.note || "").toLowerCase().includes("mobile") || !item.note?.includes("[Desktop Express]");
                return (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-white/5 bg-slate-50/50 dark:bg-[#121817] p-3 text-xs transition hover:border-slate-300 dark:hover:border-white/15"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {isMobile ? (
                          <span className="inline-flex items-center gap-1 rounded bg-purple-500/15 border border-purple-500/30 px-1.5 py-0.5 text-[9px] font-bold text-purple-400">
                            <Smartphone size={10} /> Mobile
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-jct-turquoise/15 border border-jct-turquoise/30 px-1.5 py-0.5 text-[9px] font-bold text-jct-turquoise">
                            <Monitor size={10} /> Desktop
                          </span>
                        )}

                        <span className="font-mono text-[10px] font-bold text-slate-400">
                          {item.type}
                        </span>

                        <span className="rounded bg-slate-200 dark:bg-white/10 px-1.5 py-0.2 text-[9px] font-semibold text-slate-400">
                          {item.paymentMode || "CASH"}
                        </span>
                      </div>

                      <div className="font-bold text-jct-charcoal dark:text-white truncate">
                        {item.recipientName || item.category || "Transaction"}
                      </div>

                      {item.note && (
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1">
                          {item.note.replace(/^\[Desktop Express\]\s*/i, "")}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="font-mono text-xs font-black text-jct-charcoal dark:text-white">
                        SAR {fmt(item.amount)}
                      </span>

                      <div className="flex items-center gap-1">
                        {item.billPdfUrl && onPreviewBill && (
                          <button
                            type="button"
                            onClick={() => onPreviewBill(item.billPdfUrl!)}
                            className="p-1 rounded text-jct-turquoise hover:bg-jct-turquoise/20 transition"
                            title="View Attached Bill Receipt"
                          >
                            <Eye size={12} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteFeedItem(item.id)}
                          className="p-1 rounded text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 transition"
                          title="Undo this entry"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
