import { Capacitor, registerPlugin } from "@capacitor/core";

const vault = registerPlugin<{
  read(): Promise<{ token?: string }>;
  write(options: { token: string | null }): Promise<void>;
}>("GymlicSession");

let nativeToken: string | null = null;
let boot: Promise<void> | undefined;
let pendingWrite = Promise.resolve();

export function isAndroidApp() {
  return Capacitor.getPlatform() === "android" && Capacitor.isNativePlatform();
}

export function prepareNativeSession() {
  if (!isAndroidApp()) return Promise.resolve();
  boot ??= vault.read().then(({ token }) => {
    nativeToken = token ?? null;
  }).catch(() => {
    nativeToken = null;
  });
  return boot;
}

export function getNativeToken() {
  return nativeToken;
}

export function setNativeToken(token: string | null) {
  // Hide a signed-out user's credentials immediately, even when disk I/O fails.
  if (!token) nativeToken = null;
  const write = pendingWrite.then(async () => {
    await vault.write({ token });
    nativeToken = token;
  });
  pendingWrite = write.catch(() => undefined);
  return write.catch(() => {
    throw new Error("ذخیرهٔ امن نشست روی دستگاه انجام نشد.");
  });
}
