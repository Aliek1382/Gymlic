/**
 * Client for the Gymlic PHP API, replacing supabase-js.
 *
 * The app ships as a static export, so the API base URL is substituted into
 * the bundle at build time — not read at runtime. The session token is kept
 * in localStorage and sent as a bearer header, the same shape the Supabase
 * JWT had: the static site and the API normally sit on different subdomains
 * of the same host, where cross-site cookies are unreliable.
 */

import { clearCheckinDrafts } from "@/lib/checkin-draft";
import { clearPersistedQueries } from "@/lib/query-persist";
import { clearQueue, enqueue, isAndroidWorkoutWrite, isQueueable, type Queued } from "@/lib/offline-queue";
import { clearViewAs, getViewAsToken } from "@/lib/view-as";

import { getNativeToken, isAndroidApp, setNativeToken } from "@/lib/native-session";

import { ApiError } from "./api-error";

export { ApiError } from "./api-error";

const TOKEN_STORAGE_KEY = "gymlic.token";

export function getApiBaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_API_URL;

  // These values are baked in at build time, not read when the page runs, so
  // a build that ran without them ships files with `undefined` in every URL
  // and fails at runtime with nothing explaining why. Naming the cause here
  // keeps a misconfigured deployment diagnosable from the browser.
  if (!url) {
    throw new Error(
      "NEXT_PUBLIC_API_URL هنگام build تعریف نشده بود. این مقدار در زمان build " +
        "داخل فایل‌های خروجی درج می‌شود و نه هنگام اجرا، پس تعریف‌کردن آن به‌تنهایی " +
        "کافی نیست: بعد از تنظیم، باید دوباره build و آپلود کنید. در اجرای محلی " +
        "فایل .env.local را بسازید."
    );
  }

  return url.replace(/\/$/, "");
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  // A tab showing a user's panel to an admin (lib/view-as.ts) uses that view's session.
  const viewAs = getViewAsToken();
  if (viewAs) return viewAs;
  if (isAndroidApp()) return getNativeToken();
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    // Private-mode browsers can throw on access rather than return null.
    return null;
  }
}

export async function setToken(token: string | null): Promise<void> {
  if (typeof window === "undefined") return;
  // Signing out of a view ends the view; the admin's own session and the
  // offline data that belongs to it stay as they are.
  if (getViewAsToken()) {
    if (token === null) clearViewAs();
    return;
  }
  // A queued write, and the offline copy of the data, belong to the session
  // that made them. On logout, or when a different token replaces this one,
  // both go: the next person on this browser must neither see them nor cause
  // a queued write to be sent.
  if (token !== getToken()) {
    clearCheckinDrafts();
    void clearQueue();
    void clearPersistedQueries();
  }
  if (isAndroidApp()) return setNativeToken(token);
  try {
    if (token === null) {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    } else {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Nothing to do: an unwritable store just means the session won't persist.
  }
}

const FALLBACK_MESSAGE_BY_STATUS: Record<number, string> = {
  401: "نشست شما منقضی شده است. دوباره وارد شوید.",
  403: "به این بخش دسترسی ندارید.",
  404: "موردی پیدا نشد.",
  500: "خطای سرور. لطفاً دوباره تلاش کنید.",
};

async function request<T>(
  method: string,
  path: string,
  options: { body?: unknown; formData?: FormData; queueable?: boolean } = {}
): Promise<T | Queued> {
  // A view of a user's panel only reads; the API refuses anything else
  // anyway, this just spares the round trip.
  if (method !== "GET" && path !== "/auth/logout" && getViewAsToken()) {
    throw new ApiError(
      "این نمای فقط‌خواندنی پنل کاربر است و هیچ تغییری در آن ذخیره نمی‌شود.",
      403,
      "read_only_session"
    );
  }

  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let body: BodyInit | undefined;
  if (options.formData) {
    // Let the browser set the multipart boundary itself.
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, { method, headers, body });
  } catch {
    // Only a network failure (fetch rejecting) is queued, never an HTTP
    // error response, and only for the allow-listed writes.
    if (
      options.queueable && !isAndroidApp() &&
      method !== "GET" &&
      !options.formData &&
      isQueueable(method, path, options.body) &&
      (await enqueue({ method, url: path, body: options.body, token }))
    ) {
      return { queued: true };
    }
    throw new ApiError(
      "ارتباط با سرور برقرار نشد. اتصال اینترنت خود را بررسی کنید.",
      0,
      "network_error"
    );
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(
      error?.message ??
        FALLBACK_MESSAGE_BY_STATUS[response.status] ??
        "خطای ناشناخته رخ داد.",
      response.status,
      error?.code ?? "unknown_error"
    );
  }

  return payload as T;
}

/** Queue editable PUTs even while connected, so an older retry cannot undo a new edit. */
export async function putLatest(path: string, body: unknown, replacementKey: string) {
  const token = getToken();
  if (!token || getViewAsToken()) {
    throw new ApiError("برای ثبت تغییر، با حساب خود وارد شوید.", 403, "read_only_session");
  }
  if ((isAndroidApp() && !isAndroidWorkoutWrite("PUT", path)) ||
      (!isAndroidApp() && typeof indexedDB === "undefined" && navigator.onLine)) {
    await request("PUT", path, { body });
    return { queued: false };
  }
  const stored = await enqueue({ method: "PUT", url: path, body, token, replacementKey });
  if (!stored) throw new Error("ذخیرهٔ تغییر روی دستگاه انجام نشد. دوباره تلاش کنید.");
  return { queued: true };
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path) as Promise<T>,
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, { body }) as Promise<T>,
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, { body }) as Promise<T>,
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, { body }) as Promise<T>,
  delete: <T>(path: string) => request<T>("DELETE", path) as Promise<T>,
  /**
   * For the few writes that may wait in the offline queue (see
   * lib/offline-queue.ts). Resolves to `{ queued: true }` if the network was
   * down; the caller must not treat that as a confirmed save.
   */
  queueable: {
    post: <T>(path: string, body?: unknown) =>
      request<T>("POST", path, { body, queueable: true }),
    patch: <T>(path: string, body?: unknown) =>
      request<T>("PATCH", path, { body, queueable: true }),
  },
  upload: <T>(path: string, file: File, fields?: Record<string, string>, fieldName = "file") => {
    const formData = new FormData();
    formData.append(fieldName, file);
    for (const [key, value] of Object.entries(fields ?? {})) {
      formData.append(key, value);
    }
    return request<T>("POST", path, { formData }) as Promise<T>;
  },
};

/** Builds a querystring from the params that are actually set. */
export function query(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : "";
}

/** The shape every list endpoint returns. */
export interface ListResponse<T> {
  items: T[];
}

/** Joins a profile's name parts the way every screen displays them. */
export function fullName(
  first: string | null | undefined,
  last: string | null | undefined,
  fallback = "بدون نام"
): string {
  return [first, last].filter(Boolean).join(" ") || fallback;
}
