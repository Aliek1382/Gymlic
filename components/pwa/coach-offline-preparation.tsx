"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

import { useBrowserOnline } from "@/lib/use-browser-online";
import { isViewAsTab } from "@/lib/view-as";
import { isAndroidApp } from "@/lib/native-session";

export function CoachOfflineLink() {
  if (isAndroidApp()) return null;
  return <Button asChild variant="outline"><Link href="/athletes/offline/">شاگردان آفلاین</Link></Button>;
}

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
