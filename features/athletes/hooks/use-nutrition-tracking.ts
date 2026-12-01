"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";

export type Meal = { meal_key: string; meal_name: string };
export type MealResult = "followed" | "changed" | "skipped";
export type MealLog = { meal_key: string; logged_on: string; result: MealResult; note: string; meal_name?: string | null };

type Tracking = {
  available: true;
  today: string;
  has_previous: boolean;
  historical: boolean;
  plan_id: string;
  plans: { id: string; title: string; started: string; ended: string | null }[];
  dates: string[];
  meals: Meal[];
  logs: MealLog[];
  reminders: Record<string, string | null>;
};

export function useNutritionTracking({
  planId, athleteId, viewerId, chosenPlan = "", weeksAgo = 0,
}: {
  planId?: string;
  athleteId?: string;
  viewerId?: string;
  chosenPlan?: string;
  weeksAgo?: number;
}) {
  const path = planId ? `/plans/nutrition/${planId}/tracking` : `/athletes/${athleteId}/nutrition-tracking`;
  const queryKey = ["nutrition-tracking", viewerId, path, chosenPlan, weeksAgo];
  const query = useQuery({
    queryKey,
    enabled: !!viewerId && !!(planId || athleteId),
    queryFn: () => api.get<Tracking | { available: false }>(`${path}?${new URLSearchParams({
      weeks_ago: String(weeksAgo), ...(chosenPlan ? { plan_id: chosenPlan } : {}),
    })}`),
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  return { path, queryKey, query };
}
