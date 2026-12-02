"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";

export function WorkoutNotificationTarget({ planId }: { planId: string }) {
  const search = useSearchParams();
  const requestedPlan = search.get("plan");
  const session = search.get("session");

  useEffect(() => {
    if (requestedPlan !== planId || !session) return;
    const headings = document.querySelectorAll<HTMLElement>("[data-workout-session]");
    const heading = Array.from(headings).find(item =>
      item.dataset.workoutPlan === planId && item.dataset.workoutSession === session
    );
    if (!heading) return;
    const frame = requestAnimationFrame(() => {
      heading.scrollIntoView({ block: "start" });
      heading.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [planId, requestedPlan, session]);

  return null;
}
