"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { isAndroidApp } from "@/lib/native-session";

export function AndroidRuntime() {
  useEffect(() => {
    if (!isAndroidApp()) return;
    const back = import("@capacitor/app").then(({ App }) =>
      App.addListener("backButton", ({ canGoBack }) => {
        if (canGoBack) window.history.back();
        else void App.exitApp().catch(() => undefined);
      })
    ).catch(() => undefined);

    function openExternal(event: MouseEvent) {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download")) return;
      const target = new URL(anchor.href);
      if (target.origin === window.location.origin || !["http:", "https:"].includes(target.protocol)) return;
      event.preventDefault();
      void import("@capacitor/browser").then(({ Browser }) => Browser.open({ url: target.href }))
        .catch(() => toast.error("باز کردن لینک در مرورگر ممکن نشد."));
    }

    document.addEventListener("click", openExternal);
    return () => {
      document.removeEventListener("click", openExternal);
      void back.then((handler) => handler?.remove()).catch(() => undefined);
    };
  }, []);
  return null;
}
