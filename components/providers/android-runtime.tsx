"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { AndroidDevice, androidPanelLink } from "@/lib/android-links";
import { isAndroidApp } from "@/lib/native-session";

export function AndroidRuntime() {
  useEffect(() => {
    if (!isAndroidApp()) return;
    let active = true;
    let navigation = 0;
    const navigateToAppLink = async (url?: string) => {
      if (!active || !url) return;
      const request = ++navigation;
      let target: string | null;
      try {
        const address = new URL(url);
        target = androidPanelLink(address);
        const id = address.searchParams.get("notification");
        if (target?.startsWith("/notifications/?") && id) {
          const service = await import("@/features/push/services/android-push-service");
          target = await service.resolveAndroidNotification(id);
        }
      } catch {
        return;
      }
      if (active && request === navigation && target && target !== window.location.pathname + window.location.search + window.location.hash) {
        window.location.assign(target);
      }
    };
    const refreshPush = () => {
      if (active) void import("@/features/push/services/android-push-service")
        .then(module => module.syncAndroidPushIfNeeded()).catch(() => undefined);
    };
    const listeners = import("@capacitor/app").then(({ App }) => Promise.allSettled([
      App.addListener("backButton", ({ canGoBack }) => {
        if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          return;
        }
        if (canGoBack) window.history.back();
        else void App.exitApp().catch(() => undefined);
      }),
      App.addListener("appUrlOpen", ({ url }) => { void navigateToAppLink(url); }),
      App.addListener("appStateChange", ({ isActive }) => {
        if (isActive && performance.now() > 8000) refreshPush();
      }),
    ])).catch(() => []);
    void AndroidDevice.takeLaunchUrl().then(({ url }) => navigateToAppLink(url)).catch(() => undefined);
    const refreshTimer = window.setTimeout(refreshPush, 8000);

    function openExternal(event: MouseEvent) {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download")) return;
      const target = new URL(anchor.href);
      if (target.origin === window.location.origin || !["http:", "https:"].includes(target.protocol)) return;
      event.preventDefault();
      const invite = androidPanelLink(target, true);
      if (invite) {
        window.location.assign(invite);
        return;
      }
      void import("@capacitor/browser").then(({ Browser }) => Browser.open({ url: target.href }))
        .catch(() => toast.error("باز کردن لینک در مرورگر ممکن نشد."));
    }

    document.addEventListener("click", openExternal);
    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
      document.removeEventListener("click", openExternal);
      void listeners.then(handles => Promise.allSettled(handles.map(handle =>
        handle.status === "fulfilled" ? handle.value.remove() : undefined
      )));
    };
  }, []);
  return null;
}
