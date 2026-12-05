/**
 * Offline queue for a few low-risk write requests.
 *
 * The API client queues allow-listed writes after a network failure.
 * Exercise edits are queued before sending so edits made before and after
 * reconnection keep their order. Reads are never stored here. The queue is wiped
 * on logout or whenever the session token changes (see setToken in
 * lib/api/client.ts) — the same "nothing account-specific outlives the
 * account" rule public/sw.js keeps for its caches.
 *
 * Web records retain their original token. Android records are encrypted by
 * the native bridge and bound to the session ID without storing a bearer.
 *
 * This file must not import lib/api/client.ts (which imports it).
 */

import { getNativeOfflineSession, getNativeToken, isAndroidApp, readNativeOffline, writeNativeOffline } from "@/lib/native-session";

const DB_NAME = "gymlic-offline";
const STORE = "mutations";
const CHANNEL = "gymlic-offline-queue";

export interface QueuedMutation {
  id: string;
  method: string;
  url: string;
  body: unknown;
  token: string | null;
  sessionId?: string;
  createdAt: number;
  retries: number;
  replacementKey?: string;
}

/** What a queueable write resolves to when it was stored instead of sent. */
export interface Queued {
  queued: true;
}

export function isQueued(result: unknown): result is Queued {
  return (
    typeof result === "object" &&
    result !== null &&
    (result as { queued?: unknown }).queued === true
  );
}

// The writes the API client may enqueue after a network failure. Money,
// generic DELETE requests, and operations requiring a live confirmation
// are excluded. Exercise updates enter this store directly through their service.
const QUEUEABLE: ReadonlyArray<{
  method: string;
  path: RegExp;
  accepts?: (body: unknown) => boolean;
}> = [
  // Ticking a workout day: the server ignores a repeated tick.
  { method: "POST", path: /^\/workout-day-logs$/ },
  { method: "POST", path: /^\/notes$/ },
  { method: "PATCH", path: /^\/notes\/[^/?]+$/ },
  { method: "POST", path: /^\/athletes\/[^/?]+\/measurements$/ },
  {
    // Plain text only: a media message needs its upload to have succeeded.
    method: "POST",
    path: /^\/messages$/,
    accepts: (body) => (body as { type?: unknown } | null)?.type === "text",
  },
];

export function isQueueable(method: string, path: string, body: unknown): boolean {
  const pathname = path.split("?")[0];
  return QUEUEABLE.some(
    (rule) =>
      rule.method === method &&
      rule.path.test(pathname) &&
      (rule.accepts ? rule.accepts(body) : true)
  );
}

export function isAndroidWorkoutWrite(method: string, path: string): boolean {
  return (method === "POST" && path === "/workout-day-logs") ||
    (method === "PUT" && /^\/workout-assignments\/[\w-]+\/exercise-log$/.test(path));
}

export function belongsToQueueSession(record: QueuedMutation, token: string | null): boolean {
  if (!isAndroidApp()) return record.token === token;
  return !!token && token === getNativeToken() && !!record.sessionId && record.sessionId === getNativeOfflineSession();
}

let lastNativeEdit = Promise.resolve();

function editNativeQueue(sessionId: string, change: (records: QueuedMutation[]) => QueuedMutation[]) {
  const edit = lastNativeEdit.then(async () => {
    if (getNativeOfflineSession() !== sessionId) return false;
    const records = await readNativeOffline<QueuedMutation[]>("workout-queue", sessionId) ?? [];
    const next = change(records);
    return writeNativeOffline("workout-queue", sessionId, next.length ? next : null);
  });
  lastNativeEdit = edit.then(() => undefined, () => undefined);
  return edit;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore(STORE, { keyPath: "id" });
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function storageAvailable(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined";
}

// --- pending count, for the always-visible indicator ---

let pending: readonly QueuedMutation[] = [];
const listeners = new Set<() => void>();

function publishPending(records: readonly QueuedMutation[]) {
  pending = records;
  listeners.forEach((listener) => listener());
}

export function subscribePendingCount(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPendingCount(): number {
  return pending.length;
}

export function getPendingMutations(): readonly QueuedMutation[] {
  return pending;
}

export async function refreshPendingCount(): Promise<void> {
  if (isAndroidApp()) {
    const sessionId = getNativeOfflineSession();
    if (!sessionId) return publishPending([]);
    try {
      const records = await readNativeOffline<QueuedMutation[]>("workout-queue", sessionId);
      if (sessionId === getNativeOfflineSession()) publishPending(records ?? []);
    } catch {
      if (sessionId === getNativeOfflineSession()) publishPending([]);
    }
    return;
  }
  if (!storageAvailable()) return;
  try {
    publishPending(await withStore<QueuedMutation[]>("readonly", (store) => store.getAll()));
  } catch {
    // An unreadable store just means no indicator.
  }
}

/** Other open tabs need to show replacements and deliveries from this tab. */
function openQueueChannel(): BroadcastChannel | undefined {
  try {
    return typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : undefined;
  } catch {
    return undefined;
  }
}

export function watchQueueChanges(): () => void {
  if (isAndroidApp()) return () => {};
  const channel = openQueueChannel();
  if (!channel) return () => {};
  channel.onmessage = () => void refreshPendingCount();
  return () => channel.close();
}

async function queueChanged() {
  await refreshPendingCount();
  if (isAndroidApp()) return;
  const channel = openQueueChannel();
  channel?.postMessage(null);
  channel?.close();
}

// --- queue operations ---

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Returns false when the record could not be stored, so the caller can fail normally. */
export async function enqueue(
  mutation: Pick<QueuedMutation, "method" | "url" | "body" | "token" | "replacementKey">
): Promise<boolean> {
  const record: QueuedMutation = {
    id: newId(),
    createdAt: Date.now(),
    retries: 0,
    ...mutation,
  };
  try {
    if (isAndroidApp()) {
      const sessionId = getNativeOfflineSession();
      if (!sessionId || !record.token || record.token !== getNativeToken() || !isAndroidWorkoutWrite(record.method, record.url)) return false;
      const nativeRecord = { ...record, token: null, sessionId };
      const stored = await editNativeQueue(sessionId, records => [
        ...records.filter(item => !record.replacementKey || item.replacementKey !== record.replacementKey),
        nativeRecord,
      ]);
      if (!stored) return false;
    } else if (!storageAvailable()) {
      return false;
    } else if (record.replacementKey) {
      // A new ID per revision is important: completion of an older in-flight
      // request can only remove that request, never the replacement.
      await withStore<QueuedMutation[]>("readwrite", (store) => {
        const request = store.getAll();
        request.onsuccess = () => {
          for (const previous of request.result) {
            if (previous.token === record.token && previous.replacementKey === record.replacementKey) {
              store.delete(previous.id);
            }
          }
          store.add(record);
        };
        return request;
      });
    } else {
      await withStore("readwrite", (store) => store.add(record));
    }
    await queueChanged();
    return true;
  } catch {
    return false;
  }
}

/** The oldest record, FIFO by creation time. */
export async function peek(token: string, skipped: ReadonlySet<string>): Promise<QueuedMutation | null> {
  let all: QueuedMutation[];
  if (isAndroidApp()) {
    const sessionId = getNativeOfflineSession();
    if (!sessionId || token !== getNativeToken()) return null;
    all = await readNativeOffline<QueuedMutation[]>("workout-queue", sessionId) ?? [];
  } else {
    if (!storageAvailable()) return null;
    all = await withStore<QueuedMutation[]>("readonly", (store) => store.getAll());
  }
  return all.reduce<QueuedMutation | null>((oldest, item) =>
    belongsToQueueSession(item, token) && !skipped.has(item.id) && (!oldest || item.createdAt < oldest.createdAt) ? item : oldest, null);
}

export async function remove(id: string): Promise<void> {
  if (isAndroidApp()) {
    const sessionId = getNativeOfflineSession();
    if (!sessionId) return;
    await editNativeQueue(sessionId, records => records.filter(record => record.id !== id));
  } else {
    await withStore("readwrite", (store) => store.delete(id));
  }
  await queueChanged();
}

export async function update(record: QueuedMutation): Promise<void> {
  if (isAndroidApp()) {
    if (record.sessionId) await editNativeQueue(record.sessionId, records => records.map(item => item.id === record.id ? record : item));
    return;
  }
  await withStore("readwrite", (store) => {
    const existing = store.get(record.id);
    existing.onsuccess = () => {
      if (existing.result) store.put(record);
    };
    return existing;
  });
}

/** Drops everything. Called on logout and on any session change. */
export async function clearQueue(): Promise<void> {
  publishPending([]);
  // The vault clears its files and deletes the encryption key on session change.
  if (isAndroidApp()) return;
  if (!storageAvailable()) return;
  try {
    await withStore("readwrite", (store) => store.clear());
  } catch {
    // Nothing more to do; the count below is reset regardless.
  }
  await queueChanged();
}
