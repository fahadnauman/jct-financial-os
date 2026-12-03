"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Multi-device Daily Register sync.
 *
 * - Persists the active register snapshot to /api/active-session (Prisma `ActiveRegisterSession`)
 *   shortly after any local change (file import, manual entry, POS match, edits).
 * - Polls the shared record every few seconds (and on window focus) so a change made on one
 *   device (upload, edit, "Clear / Start Over", lock) shows up on every other device without a refresh.
 * - Revision numbers + a per-tab client id prevent echo loops; unsaved local edits win over
 *   incoming remote revisions until they are flushed.
 */

export interface ActiveSessionSnapshot<I = unknown, B = unknown, E = unknown> {
  erpInvoices: I[];
  preLoggedBankInvoices: B[];
  preLoggedEntries: E[];
  reportDate: string | null;
}

export type ActiveSessionSyncState = "connecting" | "saving" | "synced" | "offline";

export interface ActiveSessionSyncStatus {
  state: ActiveSessionSyncState;
  lastSyncedAt: string | null;
  lastRemoteUpdateAt: string | null;
  remoteStatus: string | null;
  errorReason?: string | null;
}

interface RemoteSession {
  branch: string;
  status: string;
  reportDate: string | null;
  dataJson: string | null;
  revision: number;
  updatedBy: string | null;
  updatedAt: string;
}

interface UseActiveSessionSyncOptions<I, B, E> {
  branch: string;
  reportDate: string;
  enabled: boolean;
  snapshot: ActiveSessionSnapshot<I, B, E>;
  onRemoteSnapshot: (snapshot: ActiveSessionSnapshot<I, B, E>, meta: { status: string; isEmpty: boolean }) => void;
  pollMs?: number;
  debounceMs?: number;
}

const CLIENT_ID_KEY = "jct_active_session_client_id";

const isSnapshotEmpty = (s: ActiveSessionSnapshot<unknown, unknown, unknown>) =>
  s.erpInvoices.length === 0 && s.preLoggedBankInvoices.length === 0 && s.preLoggedEntries.length === 0;

/** Stable serialization; the report date only matters while the session actually holds data. */
const serializeSnapshot = (s: ActiveSessionSnapshot<unknown, unknown, unknown>): string =>
  JSON.stringify({
    erpInvoices: s.erpInvoices,
    preLoggedBankInvoices: s.preLoggedBankInvoices,
    preLoggedEntries: s.preLoggedEntries,
    reportDate: isSnapshotEmpty(s) ? null : s.reportDate,
  });

const EMPTY_SERIALIZED = serializeSnapshot({
  erpInvoices: [],
  preLoggedBankInvoices: [],
  preLoggedEntries: [],
  reportDate: null,
});

const getClientId = (): string => {
  if (typeof window === "undefined") return "server";
  try {
    const existing = window.sessionStorage.getItem(CLIENT_ID_KEY);
    if (existing) return existing;
    const fresh = `dev-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    window.sessionStorage.setItem(CLIENT_ID_KEY, fresh);
    return fresh;
  } catch {
    return `dev-${Math.random().toString(36).slice(2, 10)}`;
  }
};

const parseRemote = <I, B, E>(session: RemoteSession | null): ActiveSessionSnapshot<I, B, E> => {
  const empty: ActiveSessionSnapshot<I, B, E> = {
    erpInvoices: [],
    preLoggedBankInvoices: [],
    preLoggedEntries: [],
    reportDate: null,
  };
  if (!session || session.status === "CLEARED" || session.status === "COMPLETED" || !session.dataJson) {
    return empty;
  }
  try {
    const parsed = JSON.parse(session.dataJson) as Partial<ActiveSessionSnapshot<I, B, E>>;
    return {
      erpInvoices: Array.isArray(parsed.erpInvoices) ? parsed.erpInvoices : [],
      preLoggedBankInvoices: Array.isArray(parsed.preLoggedBankInvoices) ? parsed.preLoggedBankInvoices : [],
      preLoggedEntries: Array.isArray(parsed.preLoggedEntries) ? parsed.preLoggedEntries : [],
      reportDate: typeof parsed.reportDate === "string" ? parsed.reportDate : session.reportDate,
    };
  } catch {
    return empty;
  }
};

export function useActiveSessionSync<I, B, E>({
  branch,
  reportDate,
  enabled,
  snapshot,
  onRemoteSnapshot,
  pollMs = 30000,
  debounceMs = 700,
}: UseActiveSessionSyncOptions<I, B, E>) {
  const [status, setStatus] = useState<ActiveSessionSyncStatus>({
    state: "connecting",
    lastSyncedAt: null,
    lastRemoteUpdateAt: null,
    remoteStatus: null,
  });

  const clientIdRef = useRef<string>("");
  const revisionRef = useRef<number>(0);
  const lastKnownUpdatedAtRef = useRef<string | null>(null);
  const lastActivityRef = useRef<number>(0);
  const pollRef = useRef<((isHydration?: boolean) => Promise<void>) | null>(null);
  const lastSerializedRef = useRef<string>(EMPTY_SERIALIZED);
  const hydratedRef = useRef(false);
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttemptRef = useRef<number>(0);
  const inFlightPollRef = useRef(false);
  const snapshotRef = useRef(snapshot);
  const onRemoteRef = useRef(onRemoteSnapshot);
  const branchRef = useRef(branch);
  const reportDateRef = useRef(reportDate);

  useEffect(() => {
    snapshotRef.current = snapshot;
    onRemoteRef.current = onRemoteSnapshot;
  });

  const pushSnapshot = useCallback(async (snap: ActiveSessionSnapshot<I, B, E>) => {
    const serialized = serializeSnapshot(snap);
    const empty = isSnapshotEmpty(snap);
    const effectiveDate = snap.reportDate || reportDateRef.current || null;
    setStatus((s) => ({ ...s, state: "saving" }));
    try {
      const res = await fetch("/api/active-session", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-branch-id": branchRef.current },
        body: JSON.stringify({
          branch: branchRef.current,
          clientId: clientIdRef.current,
          baseRevision: revisionRef.current,
          status: empty ? "DRAFT" : "IN_PROGRESS",
          reportDate: effectiveDate,
          data: serialized,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { session: RemoteSession | null; merged?: boolean };
      if (data.session) {
        revisionRef.current = data.session.revision;
        lastKnownUpdatedAtRef.current = data.session.updatedAt;
      }
      lastActivityRef.current = Date.now();
      if (data.merged && data.session) {
        const mergedSnap = parseRemote<I, B, E>(data.session);
        const mergedSer = serializeSnapshot(mergedSnap);
        lastSerializedRef.current = mergedSer;
        dirtyRef.current = false;
        onRemoteRef.current(mergedSnap, {
          status: data.session.status,
          isEmpty: isSnapshotEmpty(mergedSnap),
        });
      } else {
        lastSerializedRef.current = serialized;
        dirtyRef.current = serializeSnapshot(snapshotRef.current) !== serialized;
      }
      retryAttemptRef.current = 0;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      setStatus((s) => ({
        ...s,
        state: "synced",
        lastSyncedAt: new Date().toISOString(),
        remoteStatus: data.session?.status ?? s.remoteStatus,
      }));
    } catch (err) {
      console.error("[ActiveSessionSync] Save failed (will retry):", branchRef.current, err);
      dirtyRef.current = true;
      setStatus((s) => ({ ...s, state: "offline" }));
    }
  }, []);

  const applyRemote = useCallback((session: RemoteSession | null) => {
    if (session) {
      revisionRef.current = Math.max(revisionRef.current, session.revision);
      lastKnownUpdatedAtRef.current = session.updatedAt;
    } else {
      lastKnownUpdatedAtRef.current = "NONE";
    }
    const remoteSnap = parseRemote<I, B, E>(session);
    const remoteSerialized = serializeSnapshot(remoteSnap);
    lastSerializedRef.current = remoteSerialized;
    if (remoteSerialized !== serializeSnapshot(snapshotRef.current)) {
      onRemoteRef.current(remoteSnap, {
        status: session?.status ?? "DRAFT",
        isEmpty: isSnapshotEmpty(remoteSnap),
      });
    }
    retryAttemptRef.current = 0;
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    setStatus((s) => ({
      ...s,
      state: "synced",
      lastSyncedAt: new Date().toISOString(),
      lastRemoteUpdateAt: session?.updatedAt ?? s.lastRemoteUpdateAt,
      remoteStatus: session?.status ?? null,
    }));
  }, []);

  const poll = useCallback(
    async (isHydration = false) => {
      if (inFlightPollRef.current) return;
      inFlightPollRef.current = true;
      try {
        // Unsaved local edits win: flush them before accepting remote revisions
        if (!isHydration && (saveTimerRef.current || dirtyRef.current)) {
          if (!saveTimerRef.current && dirtyRef.current) {
            await pushSnapshot(snapshotRef.current);
          }
          return;
        }
        const sincePart =
          !isHydration && lastKnownUpdatedAtRef.current
            ? `&since=${encodeURIComponent(lastKnownUpdatedAtRef.current)}`
            : "";
        const url = `/api/active-session?branch=${encodeURIComponent(branchRef.current)}&date=${encodeURIComponent(
          reportDateRef.current
        )}${sincePart}`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          console.error("[Sync Error]", url, res.status, errText);
          const isQuota = errText.includes("quota") || errText.includes("53000");
          throw Object.assign(new Error(`HTTP ${res.status}`), { isQuota, errText });
        }
        const data = (await res.json()) as {
          session?: RemoteSession | null;
          unchanged?: boolean;
          updatedAt?: string | null;
        };
        if (data.unchanged) {
          retryAttemptRef.current = 0;
          setStatus((s) => ({
            ...s,
            state: "synced",
            errorReason: null,
            lastSyncedAt: new Date().toISOString(),
          }));
          return;
        }
        const session = data.session ?? null;

        if (isHydration) {
          hydratedRef.current = true;
          const remoteSnap = parseRemote<I, B, E>(session);
          if (isSnapshotEmpty(remoteSnap) && !isSnapshotEmpty(snapshotRef.current)) {
            // Fresh PDF upload or reopened draft already populated local state for this date: publish it
            if (session) revisionRef.current = session.revision;
            await pushSnapshot(snapshotRef.current);
            return;
          }
          applyRemote(session);
          return;
        }

        // A save may have started while the request was in flight
        if (saveTimerRef.current || dirtyRef.current) return;

        if (session && session.revision > revisionRef.current) {
          applyRemote(session);
        } else {
          retryAttemptRef.current = 0;
          setStatus((s) =>
            s.state === "offline" || s.state === "connecting"
              ? { ...s, state: "synced", lastSyncedAt: s.lastSyncedAt || new Date().toISOString() }
              : s
          );
        }
      } catch (err) {
        const isQuota = Boolean((err as { isQuota?: boolean })?.isQuota);
        console.error("[ActiveSessionSync] Poll failed for branch:", branchRef.current, err);
        setStatus((s) => ({
          ...s,
          state: "offline",
          errorReason: isQuota ? "NEON_QUOTA_EXCEEDED" : null,
        }));
        if (!retryTimerRef.current && enabled) {
          const baseDelay = isQuota ? 30000 : 1500;
          const delay = Math.min(60000, baseDelay * Math.pow(2, retryAttemptRef.current));
          retryAttemptRef.current = Math.min(retryAttemptRef.current + 1, 4);
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            void pollRef.current?.(!hydratedRef.current);
          }, delay);
        }
      } finally {
        inFlightPollRef.current = false;
      }
    },
    [applyRemote, pushSnapshot, enabled]
  );

  const retrySyncNow = useCallback(() => {
    retryAttemptRef.current = 0;
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    setStatus((s) => ({ ...s, state: "connecting" }));
    void poll(!hydratedRef.current);
  }, [poll]);

  useEffect(() => {
    pollRef.current = poll;
    if (lastActivityRef.current === 0) {
      lastActivityRef.current = Date.now();
    }
  }, [poll]);

  // Hydrate + start polling (re-hydrate whenever branch or reportDate changes)
  useEffect(() => {
    if (!enabled || !branch || !reportDate) return;
    clientIdRef.current = clientIdRef.current || getClientId();
    branchRef.current = branch;
    reportDateRef.current = reportDate;
    hydratedRef.current = false;
    revisionRef.current = 0;
    lastKnownUpdatedAtRef.current = null;
    lastActivityRef.current = Date.now();
    dirtyRef.current = false;
    lastSerializedRef.current = EMPTY_SERIALIZED;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    void poll(true);

    const isUserTyping = () => {
      if (typeof document === "undefined") return false;
      const tag = document.activeElement?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    };

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener("mousemove", markActive, { passive: true });
    window.addEventListener("pointerdown", markActive, { passive: true });
    window.addEventListener("keydown", markActive, { passive: true });
    window.addEventListener("touchstart", markActive, { passive: true });

    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      // Pause background polling after >4 minutes of inactivity so Neon scales to zero
      if (Date.now() - lastActivityRef.current > 240_000) return;
      if (hydratedRef.current && isUserTyping()) return;
      void poll(!hydratedRef.current);
    }, pollMs);

    const handleFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      lastActivityRef.current = Date.now();
      void poll(!hydratedRef.current);
    };
    const handleOnline = () => {
      lastActivityRef.current = Date.now();
      retryAttemptRef.current = 0;
      void poll(!hydratedRef.current);
    };
    window.addEventListener("focus", handleFocus);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleFocus);

    return () => {
      clearInterval(interval);
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      window.removeEventListener("mousemove", markActive);
      window.removeEventListener("pointerdown", markActive);
      window.removeEventListener("keydown", markActive);
      window.removeEventListener("touchstart", markActive);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleFocus);
    };
  }, [enabled, branch, reportDate, pollMs, poll]);

  // Debounced persistence whenever local session data changes (never flush when disabled / logged out)
  const serializedLocal = serializeSnapshot(snapshot);
  useEffect(() => {
    if (!enabled) {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      dirtyRef.current = false;
      return;
    }
    if (!hydratedRef.current) return;
    if (serializedLocal === lastSerializedRef.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void pushSnapshot(snapshotRef.current);
    }, debounceMs);
  }, [serializedLocal, enabled, debounceMs, pushSnapshot]);

  useEffect(
    () => () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    },
    []
  );

  /** "Clear / Start Over": wipe the shared draft for every device. */
  const clearRemoteSession = useCallback(async (finalStatus: "CLEARED" | "COMPLETED" = "CLEARED") => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    dirtyRef.current = false;
    lastSerializedRef.current = EMPTY_SERIALIZED;
    setStatus((s) => ({ ...s, state: "saving" }));
    try {
      const res =
        finalStatus === "CLEARED"
          ? await fetch(
              `/api/active-session?branch=${encodeURIComponent(branchRef.current)}&date=${encodeURIComponent(
                reportDateRef.current
              )}&clientId=${encodeURIComponent(clientIdRef.current)}`,
              { method: "DELETE" }
            )
          : await fetch("/api/active-session", {
              method: "PUT",
              headers: { "Content-Type": "application/json", "x-branch-id": branchRef.current },
              body: JSON.stringify({
                branch: branchRef.current,
                clientId: clientIdRef.current,
                status: "COMPLETED",
                reportDate: reportDateRef.current || null,
                data: null,
              }),
            });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { session: RemoteSession | null };
      if (data.session) revisionRef.current = data.session.revision;
      setStatus((s) => ({
        ...s,
        state: "synced",
        lastSyncedAt: new Date().toISOString(),
        remoteStatus: data.session?.status ?? finalStatus,
      }));
    } catch (err) {
      console.warn("Active session clear failed:", err);
      // Local state is already empty; flag dirty so the empty snapshot is retried on the next poll
      dirtyRef.current = true;
      lastSerializedRef.current = "__unsynced__";
      setStatus((s) => ({ ...s, state: "offline" }));
    }
  }, []);

  return { syncStatus: status, clearRemoteSession, retrySyncNow };
}
