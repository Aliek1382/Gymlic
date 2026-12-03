"use client";

import { useSyncExternalStore } from "react";

function subscribeOnline(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function useBrowserOnline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}
