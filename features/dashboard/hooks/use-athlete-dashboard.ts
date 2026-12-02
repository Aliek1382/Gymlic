"use client";

import { useQuery } from "@tanstack/react-query";
import { useWorkoutToday } from "@/features/athletes/hooks/use-workout-today";

import { getAthleteDashboard } from "../services/athlete-dashboard-service";

export function useAthleteDashboard(athleteId: string) {
  const date = useWorkoutToday();
  return useQuery({
    queryKey: ["dashboard", "athlete-dashboard", athleteId, date],
    queryFn: getAthleteDashboard,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}
