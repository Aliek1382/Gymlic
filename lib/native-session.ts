import { Capacitor, registerPlugin } from "@capacitor/core";

type OfflineStore = "snapshot" | "workout-queue";
type OfflineRequest = { name: OfflineStore; sessionId: string };

const vault = registerPlugin<{
  read(): Promise<{ token?: string; sessionId?: string }>;
  write(options: { token: string | null }): Promise<{ sessionId?: string }>;
  readOffline(options: OfflineRequest): Promise<{ value?: string }>;
  writeOffline(options: OfflineRequest & { value: string | null }): Promise<void>;
}>("GymlicSession");

let nativeToken: string | null = null;
let nativeSessionId: string | null = null;
let boot: Promise<void> | undefined;
let pendingWrite = Promise.resolve();
let writeRevision = 0;

export function isAndroidApp() {
  return Capacitor.getPlatform() === "android" && Capacitor.isNativePlatform();
}

export function prepareNativeSession() {
  if (!isAndroidApp()) return Promise.resolve();
  boot ??= vault.read().then(({ token, sessionId }) => {
    nativeToken = token ?? null;
    nativeSessionId = sessionId ?? null;
  }).catch(() => {
    nativeToken = null;
    nativeSessionId = null;
  });
  return boot;
}

export function getNativeToken() {
  return nativeToken;
}

export function setNativeToken(token: string | null) {
  const revision = ++writeRevision;
  // Stop old requests immediately on logout or account switch.
  if (token !== nativeToken) {
    nativeToken = null;
    nativeSessionId = null;
  }
  const write = pendingWrite.then(async () => {
    const { sessionId } = await vault.write({ token });
    if (revision === writeRevision) {
      nativeToken = token;
      nativeSessionId = sessionId ?? null;
    }
  });
  pendingWrite = write.catch(() => undefined);
  return write.catch(() => {
    throw new Error("ذخیرهٔ امن نشست روی دستگاه انجام نشد.");
  });
}

export function getNativeOfflineSession() {
  return nativeSessionId;
}

export async function readNativeOffline<T>(name: OfflineStore, sessionId: string): Promise<T | undefined> {
  if (sessionId !== nativeSessionId) return undefined;
  const { value } = await vault.readOffline({ name, sessionId });
  return value && sessionId === nativeSessionId ? JSON.parse(value) as T : undefined;
}

export async function writeNativeOffline(name: OfflineStore, sessionId: string, value: unknown): Promise<boolean> {
  if (sessionId !== nativeSessionId) return false;
  await vault.writeOffline({ name, sessionId, value: value === null ? null : JSON.stringify(value) });
  return sessionId === nativeSessionId;
}
