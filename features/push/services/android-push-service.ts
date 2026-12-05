import { AndroidDevice, androidPanelLink } from "@/lib/android-links";
import { api, getApiBaseUrl, getToken } from "@/lib/api/client";
import type { PushStatus } from "./push-service";

export async function getAndroidPushStatus(): Promise<PushStatus> {
  const status = await AndroidDevice.status();
  if (!status.configured) return "android-setup";
  return status.enabled ? (status.allowed ? "on" : "denied") : "off";
}

async function registerDevice(token: string) {
  const registration = await AndroidDevice.registration();
  if (token !== getToken()) return;
  await api.post("/push/android/subscribe", registration);
  if (token === getToken()) await AndroidDevice.activate({ binding_id: registration.binding_id });
}

export async function enableAndroidPush() {
  const token = getToken();
  if (!token) throw new Error("برای فعال‌سازی اعلان، دوباره وارد حساب شوید.");
  await AndroidDevice.requestPermission();
  await registerDevice(token);
}

let refresh: Promise<void> | undefined;
export function syncAndroidPushIfNeeded() {
  const token = getToken();
  if (!token || !navigator.onLine || refresh) return;
  refresh = AndroidDevice.status().then(async status => {
    if (status.configured && status.allowed && status.needsSync && token === getToken()) {
      await registerDevice(token);
    }
  }).catch(() => undefined).finally(() => { refresh = undefined; });
}

export async function disableAndroidPush() {
  const token = getToken();
  const device = await AndroidDevice.deactivate();
  if (token && token === getToken() && navigator.onLine) {
    await api.post("/push/android/unsubscribe", device);
  }
}

export async function sendAndroidPushTest() {
  await api.post("/push/android/test", await AndroidDevice.device());
}

export async function showAndroidLocalTest() {
  await AndroidDevice.requestPermission();
  await AndroidDevice.localTest();
}

export async function resolveAndroidNotification(id: string): Promise<string> {
  const inbox = "/notifications/";
  const token = getToken();
  if (!token || !navigator.onLine || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return inbox;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(`${getApiBaseUrl()}/notifications/${id}/destination`, {
      headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
    });
    if (!response.ok || getToken() !== token) return inbox;
    const { link } = await response.json() as { link: string | null };
    if (getToken() !== token) return inbox;
    void api.post(`/notifications/${id}/read`).catch(() => undefined);
    return link ? androidPanelLink(new URL(link, "https://gymlic-panel.ir")) ?? inbox : inbox;
  } catch {
    return inbox;
  } finally {
    window.clearTimeout(timeout);
  }
}
