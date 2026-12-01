"use client";

import { useEffect } from "react";

export function workoutSessionAnchor(planId: string, index: number) {
  return `workout-${planId}-${index + 1}`;
}

export function mealTrackingAnchor(planId: string, mealKey?: string) {
  return mealKey ? `nutrition-${planId}-${mealKey}` : `nutrition-${planId}`;
}

export function usePlanFocus(baseId: string | undefined, ready: boolean) {
  useEffect(() => {
    if (!baseId || !ready) return;
    const targetId = window.location.hash.slice(1);
    if (targetId !== baseId && !targetId.startsWith(baseId + "-")) return;
    const target = document.getElementById(targetId);
    if (!target) return;
    const frame = window.requestAnimationFrame(() => {
      target.scrollIntoView({ block: "start" });
      target.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [baseId, ready]);
}
