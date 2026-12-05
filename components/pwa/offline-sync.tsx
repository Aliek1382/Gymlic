"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { getToken } from "@/lib/api/client";
import { getPendingCount, refreshPendingCount, watchQueueChanges } from "@/lib/offline-queue";
import { flushQueue } from "@/lib/offline-sync";
import { isAndroidApp } from "@/lib/native-session";
import { isViewAsTab } from "@/lib/view-as";

/**
 * Sends the offline queue when the browser comes back online, and once when
 * the app opens if something is waiting. See lib/offline-queue.ts.
 */
export function OfflineSync() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;
    let wasInactive = false;
    const flush = async (refreshActive = false) => {
      // No session, nothing to deliver; the queue is cleared at logout anyway.
      const token = getToken();
      if (!token || isViewAsTab()) return;
      const delivered = await flushQueue();
      if (getToken() !== token) return;
      if (delivered > 0) void queryClient.invalidateQueries();
      else if (refreshActive) void queryClient.invalidateQueries({ type: "active" });
    };

    void refreshPendingCount().then(() => {
      if (active && navigator.onLine && getPendingCount() > 0) void flush();
    });
    const stopWatching = watchQueueChanges();
    const retryPending = () => {
      if (navigator.onLine && getPendingCount() > 0) void flush();
    };
    const nativeListener = isAndroidApp() ? import("@capacitor/app").then(({ App }) =>
      App.addListener("appStateChange", ({ isActive }) => {
        // The bridge may report active during boot. Retry pending writes on
        // any activation, but only refresh the whole screen on a real return.
        const returned = isActive && wasInactive;
        wasInactive = !isActive;
        if (active && isActive && navigator.onLine && (returned || getPendingCount() > 0)) {
          void flush(returned);
        }
      })
    ).catch(() => undefined) : undefined;
    const onOnline = () => void flush();
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", retryPending);
    const interval = window.setInterval(retryPending, 30_000);
    return () => {
      active = false;
      void nativeListener?.then(handle => handle?.remove()).catch(() => undefined);
      stopWatching();
      window.clearInterval(interval);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", retryPending);
    };
  }, [queryClient]);

  return null;
}
