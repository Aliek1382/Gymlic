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
    if (isAndroidApp()) return;
    const flush = async () => {
      // No session, nothing to deliver; the queue is cleared at logout anyway.
      const token = getToken();
      if (!token || isViewAsTab()) return;
      const delivered = await flushQueue();
      if (delivered > 0 && getToken() === token) void queryClient.invalidateQueries();
    };

    void refreshPendingCount().then(() => {
      if (navigator.onLine) void flush();
    });
    const stopWatching = watchQueueChanges();
    const retryPending = () => {
      if (navigator.onLine && getPendingCount() > 0) void flush();
    };
    window.addEventListener("online", flush);
    window.addEventListener("focus", retryPending);
    const interval = window.setInterval(retryPending, 30_000);
    return () => {
      stopWatching();
      window.clearInterval(interval);
      window.removeEventListener("online", flush);
      window.removeEventListener("focus", retryPending);
    };
  }, [queryClient]);

  return null;
}
