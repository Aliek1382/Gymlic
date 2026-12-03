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
 * A record keeps the token that was valid when the action was taken. It is
 * replayed with that token, never with whatever getToken() returns later: a
 * different user signing in on this browser must not get a queued write sent
 * under their identity.
 *
 * This file must not import lib/api/client.ts (which imports it).
 */

const DB_NAME = "gymlic-offline";
const STORE = "mutations";
const CHANNEL = "gymlic-offline-queue";

export interface QueuedMutation {
  id: string;
  method: string;
  url: string;
  body: unknown;
  token: string | null;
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
  const channel = openQueueChannel();
  if (!channel) return () => {};
  channel.onmessage = () => void refreshPendingCount();
  return () => channel.close();
}

async function queueChanged() {
  await refreshPendingCount();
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
  if (!storageAvailable()) return false;
  const record: QueuedMutation = {
    id: newId(),
    createdAt: Date.now(),
    retries: 0,
    ...mutation,
  };
  try {
    if (record.replacementKey) {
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
  if (!storageAvailable()) return null;
  const all = await withStore<QueuedMutation[]>("readonly", (store) => store.getAll());
  return all.reduce<QueuedMutation | null>((oldest, item) =>
    item.token === token && !skipped.has(item.id) && (!oldest || item.createdAt < oldest.createdAt) ? item : oldest, null);
}

export async function remove(id: string): Promise<void> {
  await withStore("readwrite", (store) => store.delete(id));
  await queueChanged();
}

export async function update(record: QueuedMutation): Promise<void> {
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
  if (!storageAvailable()) return;
  try {
    await withStore("readwrite", (store) => store.clear());
  } catch {
    // Nothing more to do; the count below is reset regardless.
  }
  await queueChanged();
}
