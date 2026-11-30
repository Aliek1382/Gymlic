"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { getPersianWeekStart, toDateKey } from "../utils/workout-plan-weekday";

export type WeeklyWorkout = {
  assignmentId: string;
  sessionsPerWeek: number;
  doneThisWeek: number;
  percent: number | null;
  streakWeeks: number;
  scheduledKeys: string[];
  doneKeys: Record<string, string>;
};

export function useWeeklyWorkout(enabled: boolean) {
  return useQuery({
    queryKey: ["athletes", "weekly-workout", toDateKey(getPersianWeekStart())],
    queryFn: async () => (await api.get<{ summary: WeeklyWorkout | null }>("/workout-day-logs/weekly")).summary,
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}
