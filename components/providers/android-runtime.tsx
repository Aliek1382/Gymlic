"use client";

import { useEffect } from "react";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { toast } from "sonner";
import { isAndroidApp } from "@/lib/native-session";

export function AndroidRuntime() {
  useEffect(() => {
    if (!isAndroidApp()) return;
    const back = App.addListener("backButton", ({ canGoBack }) => {
      if (canGoBack) window.history.back();
      else void App.exitApp().catch(() => undefined);
    });

    function openExternal(event: MouseEvent) {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download")) return;
      const target = new URL(anchor.href);
      if (target.origin === window.location.origin || !["http:", "https:"].includes(target.protocol)) return;
      event.preventDefault();
      void Browser.open({ url: target.href }).catch(() => toast.error("باز کردن لینک در مرورگر ممکن نشد."));
    }

    document.addEventListener("click", openExternal);
    return () => {
      document.removeEventListener("click", openExternal);
      void back.then((handler) => handler.remove()).catch(() => undefined);
    };
  }, []);
  return null;
}
