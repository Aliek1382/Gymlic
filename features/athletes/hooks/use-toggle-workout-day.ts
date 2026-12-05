"use client";

import { flushQueue, notifyIfQueued } from "@/lib/offline-sync";
import { isQueued } from "@/lib/offline-queue";
import { isAndroidApp } from "@/lib/native-session";
import { getToken } from "@/lib/api/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  deleteWorkoutDayLog,
  logWorkoutDay,
} from "../services/workout-log-service";
import { getPersianWeekStart, toDateKey } from "../utils/workout-plan-weekday";
import { workoutToday } from "../utils/workout-period";

// Ticks a day for today, or clears the tick when `existingLogId` is given —
// the caller already knows whether this week holds a log for the day.
export function useToggleWorkoutDay(assignmentId: string, scheduled = false) {
  const queryClient = useQueryClient();
  const weekStart = toDateKey(getPersianWeekStart());

  return useMutation({
    mutationFn: ({
      dayKey,
      existingLogId,
    }: {
      dayKey: string;
      existingLogId: string | null;
    }) =>
      existingLogId
        ? deleteWorkoutDayLog(existingLogId)
        : logWorkoutDay(assignmentId, dayKey, scheduled ? workoutToday() : toDateKey(new Date())),
    onSuccess: (result) => {
      if (isQueued(result) && isAndroidApp() && navigator.onLine) {
        const token = getToken();
        void flushQueue().then(delivered => {
          if (delivered > 0 && getToken() === token) void queryClient.invalidateQueries();
        });
        return;
      }
      if (notifyIfQueued(result)) return;
      void queryClient.invalidateQueries({ queryKey: ["athletes", "weekly-workout"] });
      void queryClient.invalidateQueries({ queryKey: ["athletes", "day-logs", weekStart] });
    },
  });
}
