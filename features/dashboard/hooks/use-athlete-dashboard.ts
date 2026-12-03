"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useWorkoutToday } from "@/features/athletes/hooks/use-workout-today";
import { SNAPSHOT_MAX_AGE_MS } from "@/lib/query-persist";

import { getAthleteDashboard } from "../services/athlete-dashboard-service";
import type { AthleteDashboardData } from "../types/dashboard-types";

export function useAthleteDashboard(athleteId: string) {
  const date = useWorkoutToday();
  const client = useQueryClient();
  const key = ["dashboard", "athlete-dashboard", athleteId];
  return useQuery({
    queryKey: [...key, date],
    queryFn: getAthleteDashboard,
    // The API's notion of today's plan changes at Tehran midnight. A new
    // date starts a fresh request but can still open yesterday's saved view.
    initialData: () => {
      if (typeof navigator === "undefined" || navigator.onLine) return undefined;
      const latest = client.getQueryCache().findAll({ queryKey: key }).sort(
        (left, right) => right.state.dataUpdatedAt - left.state.dataUpdatedAt
      )[0];
      if (!latest || Date.now() - latest.state.dataUpdatedAt > SNAPSHOT_MAX_AGE_MS) return undefined;
      return latest.state.data as AthleteDashboardData | undefined;
    },
    initialDataUpdatedAt: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}
