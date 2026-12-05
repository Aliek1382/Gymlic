"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

import { useBrowserOnline } from "@/lib/use-browser-online";
import { isViewAsTab } from "@/lib/view-as";

export function CoachOfflinePreparation() {
  const online = useBrowserOnline();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (isViewAsTab()) return;
    if (!online) {
      if (pathname === "/" || /^\/(dashboard|athletes)\/?$/.test(pathname)) router.replace("/athletes/offline/");
      return;
    }
    const prepare = () => navigator.serviceWorker?.controller?.postMessage({ type: "PREPARE_OFFLINE_SHELLS", audience: "trainer" });
    const timer = window.setTimeout(() => {
      prepare();
      navigator.serviceWorker?.addEventListener("controllerchange", prepare);
    }, 2500);
    return () => {
      window.clearTimeout(timer);
      navigator.serviceWorker?.removeEventListener("controllerchange", prepare);
    };
  }, [online, pathname, router]);

  return null;
}
