import { registerPlugin } from "@capacitor/core";

export const SITE_ORIGIN = "https://gymlic-panel.ir";
const PANEL_PATHS = new Set([
  "/athletes", "/athletes/profile", "/calendar", "/classes", "/dashboard", "/finance",
  "/invitation", "/invoices",
  "/learning", "/member-payments", "/members", "/members/profile", "/membership", "/messages", "/notifications", "/nutrition", "/nutrition-programs", "/progress",
  "/questionnaires", "/settings", "/subscription", "/tickets", "/trainers", "/workout", "/workout-programs",
]);

export const AndroidDevice = registerPlugin<{
  takeLaunchUrl(): Promise<{ url?: string }>;
  status(): Promise<{ configured: boolean; enabled: boolean; allowed: boolean; needsSync: boolean }>;
  requestPermission(): Promise<void>;
  registration(): Promise<{ device_id: string; binding_id: string; registration_token: string }>;
  activate(options: { binding_id: string }): Promise<void>;
  deactivate(): Promise<{ device_id: string }>;
  device(): Promise<{ device_id: string }>;
  localTest(): Promise<void>;
}>("GymlicNotifications");

export function androidPanelLink(url: URL, invitesOnly = false): string | null {
  if (url.origin !== SITE_ORIGIN || url.username || url.password) return null;
  if (/^\/join\/[A-Za-z0-9_-]{1,128}\/?$/.test(url.pathname)) {
    return url.pathname.endsWith("/") ? url.pathname : url.pathname + "/";
  }
  const path = url.pathname.replace(/\/$/, "");
  if (invitesOnly || !PANEL_PATHS.has(path)) return null;
  return path + "/" + url.search + url.hash;
}
