/**
 * Keeps the last successfully fetched data in IndexedDB so the installed app
 * can open and show it without a connection (public/sw.js supplies the app
 * shell; this supplies the data).
 *
 * This is account data at rest in the browser, so it is bound to the session
 * that produced it: the snapshot stores a hash of that session's token and is
 * ignored unless it matches the current one, and it is deleted on logout and
 * whenever the token changes (setToken in lib/api/client.ts) — the same rule
 * lib/offline-queue.ts follows.
 *
 * This file must not import lib/api/client.ts (which imports it).
 */

import {
  dehydrate,
  hydrate,
  type DehydratedState,
  type QueryClient,
} from "@tanstack/react-query";

import { workoutToday } from "@/features/athletes/utils/workout-period";
import { isMessageQuery, limitOfflineMessages } from "@/features/messages/services/offline-messages";
import { isNetworkError } from "@/lib/api/api-error";
import { getNativeOfflineSession, isAndroidApp, readNativeOffline, writeNativeOffline } from "@/lib/native-session";
import { setLastSyncedAt } from "@/lib/sync-status";
import { isViewAsTab } from "@/lib/view-as";

const DB_NAME = "gymlic-offline-data";
const STORE = "snapshot";
const KEY = "queries";
const TOKEN_KEY = "gymlic.token";
const SAVE_DELAY_MS = 1000;

/** How long a snapshot stays usable. Past this, offline shows nothing rather than very old data. */
export const SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

interface Snapshot {
  tokenHash: string;
  savedAt: number;
  state: DehydratedState;
}

function available(): boolean {
  return typeof window !== "undefined" && typeof indexedDB !== "undefined" && !isAndroidApp();
}

function readToken(): string | null {
  // A tab viewing a user's panel keeps nothing: their data must not land in
  // the admin's offline copy, and the admin's must not show in the view.
  if (isViewAsTab()) return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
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

type SessionValue<T> = { tokenHash: string; value: T };

export async function readSessionOfflineValue<T>(key: string): Promise<T | undefined> {
  const token = readToken();
  if (!available() || !token) return undefined;
  const tokenHash = await hashToken(token);
  const saved = await withStore<SessionValue<T> | undefined>("readonly", store => store.get(key));
  return readToken() === token && saved?.tokenHash === tokenHash ? saved.value : undefined;
}

/** Applies edits atomically, so two open tabs cannot overwrite each other's selections. */
export async function changeSessionOfflineValue<T>(key: string, change: (value: T | undefined) => T): Promise<boolean> {
  const token = readToken();
  if (!available() || !token) return false;
  const tokenHash = await hashToken(token);
  let changed = false;
  await withStore<SessionValue<T> | undefined>("readwrite", store => {
    const request = store.get(key);
    request.onsuccess = () => {
      if (readToken() !== token) return;
      const saved = request.result;
      const value = change(saved?.tokenHash === tokenHash ? saved.value : undefined);
      store.put({ tokenHash, value }, key);
      changed = true;
    };
    return request;
  });
  return changed;
}

function sharedOfflineQuery(key: readonly unknown[]): boolean {
  return isMessageQuery(key) || (key[0] === "auth" && key[1] === "context") ||
    (key[0] === "site-settings" && key[1] === "public");
}

type OfflineAccount = {
  userId?: string;
  accountType?: string;
  activeMembership?: { clubId: string; clubStatus: string; role: string } | null;
};

function nativeWorkoutQuery(account: OfflineAccount | undefined, key: readonly unknown[]): boolean {
  if (account?.accountType !== "athlete" || !account.userId) return false;
  const [scope, type, id, owner] = key;
  if (scope === "auth") return type === "context";
  if (scope === "site-settings") return type === "public";
  if (scope === "dashboard") return type === "athlete-dashboard" && id === account.userId;
  if (scope === "exercise-logs") return type === account.userId;
  if (scope !== "athletes") return false;
  return (type === "my-plans" && id === "workout") || type === "workout-plan-days" ||
    type === "weekly-workout" || (type === "day-logs" && (id !== "history" || owner === account.userId));
}

function canPersistQuery(account: OfflineAccount | undefined, key: readonly unknown[]): boolean {
  if (key[0] === "club-classes") {
    const member = account?.activeMembership;
    return account?.accountType === "club" && !!member && member.clubStatus === "active" &&
      (member.role === "owner" || member.role === "reception") && member.clubId === key[1] && key[2] === workoutToday();
  }
  return account?.accountType !== "trainer" || sharedOfflineQuery(key);
}

/** Deletes the snapshot. Called on logout and on any session change. */
export async function clearPersistedQueries(): Promise<void> {
  setLastSyncedAt(null);
  if (!available()) return;
  try {
    await withStore("readwrite", (store) => store.clear());
  } catch {
    // Nothing more to do.
  }
}

/** Loads the snapshot into the client when it belongs to the current session. Returns its save time. */
export async function restoreQueries(queryClient: QueryClient): Promise<number | null> {
  if (isAndroidApp()) {
    const sessionId = getNativeOfflineSession();
    if (!sessionId) return null;
    try {
      const saved = await readNativeOffline<Snapshot>("snapshot", sessionId);
      if (!saved || saved.tokenHash !== sessionId || Date.now() - saved.savedAt > SNAPSHOT_MAX_AGE_MS) return null;
      hydrate(queryClient, saved.state);
      return saved.savedAt;
    } catch {
      return null;
    }
  }
  if (!available()) return null;
  try {
    const token = readToken();
    if (!token) return null;

    const [snapshot, tokenHash] = await Promise.all([
      withStore<Snapshot | undefined>("readonly", (store) => store.get(KEY)),
      hashToken(token),
    ]);
    if (!snapshot || readToken() !== token) return null;
    if (snapshot.tokenHash !== tokenHash || Date.now() - snapshot.savedAt > SNAPSHOT_MAX_AGE_MS) {
      await withStore("readwrite", store => store.delete(KEY));
      return null;
    }

    const auth = snapshot.state.queries.find(({ queryKey }) =>
      queryKey[0] === "auth" && queryKey[1] === "context"
    )?.state.data as OfflineAccount | undefined;
    const previous = snapshot.state.queries;
    snapshot.state.queries = limitOfflineMessages(previous.filter(({ queryKey }) => canPersistQuery(auth, queryKey)));
    if (snapshot.state.queries.length !== previous.length || previous.some(query => isMessageQuery(query.queryKey))) {
      await withStore<Snapshot | undefined>("readwrite", store => {
        const request = store.get(KEY);
        request.onsuccess = () => {
          const current = request.result;
          if (readToken() === token && current?.tokenHash === tokenHash && current.savedAt === snapshot.savedAt) {
            store.put(snapshot, KEY);
          }
        };
        return request;
      });
    }
    if (readToken() !== token) return null;
    hydrate(queryClient, snapshot.state);
    return snapshot.savedAt;
  } catch {
    return null;
  }
}

/** Saves the client's successful queries, debounced, whenever the cache changes. Returns an unsubscribe. */
export function startPersistingQueries(
  queryClient: QueryClient,
  onSaved?: (savedAt: number) => void
): () => void {
  const native = isAndroidApp();
  if (!native && !available()) return () => undefined;
  const sessionKey = native ? getNativeOfflineSession : readToken;
  const allowed = native ? nativeWorkoutQuery : canPersistQuery;

  let timer: ReturnType<typeof setTimeout> | undefined;

  const save = async (token: string) => {
    try {
      if (sessionKey() !== token) return;
      const auth = queryClient.getQueryData<OfflineAccount>(["auth", "context"]);
      if (!auth || (native && auth.accountType !== "athlete")) return;
      const state = dehydrate(queryClient, {
        shouldDehydrateQuery: (query) => query.meta?.persist !== false &&
          allowed(auth, query.queryKey) && (
          query.state.status === "success" ||
          (query.state.data !== undefined && isNetworkError(query.state.error))
        ),
      });
      // Keep the last successful values even when a later refresh failed.
      for (const query of state.queries) {
        if (query.state.status === "error") {
          query.state = {
            ...query.state, status: "success", fetchStatus: "idle",
            error: null, fetchFailureCount: 0, fetchFailureReason: null,
          };
        }
      }
      if (native) state.mutations = [];
      else state.queries = limitOfflineMessages(state.queries);
      const snapshot: Snapshot = {
        tokenHash: native ? token : await hashToken(token),
        savedAt: Date.now(),
        state,
      };
      // The session may have ended while hashing; don't resurrect its data.
      if (sessionKey() !== token) return;
      if (native) {
        if (!await writeNativeOffline("snapshot", token, snapshot)) return;
      } else {
        await withStore("readwrite", (store) => store.put(snapshot, KEY));
      }
      if (sessionKey() === token) onSaved?.(snapshot.savedAt);
    } catch {
      // A failed save only costs the offline copy.
    }
  };

  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    // Ignore explicitly private and manually seeded data as sync signals.
    if (event.query.meta?.persist === false || event.action.manual || !navigator.onLine) return;
    const auth = queryClient.getQueryData<OfflineAccount>(["auth", "context"]);
    if (!allowed(auth, event.query.queryKey)) return;
    const token = sessionKey();
    if (!token) return;
    clearTimeout(timer);
    timer = setTimeout(() => void save(token), native ? 250 : SAVE_DELAY_MS);
  });

  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}
