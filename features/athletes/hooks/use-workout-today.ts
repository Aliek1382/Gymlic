"use client";

import { useEffect, useState } from "react";
import { workoutToday } from "../utils/workout-period";

export function useWorkoutToday(enabled = true): string {
  const [day, setDay] = useState(workoutToday);
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => setDay(workoutToday());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [enabled]);
  return day;
}
