import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { api, putLatest } from "@/lib/api/client";

export type MealResult = "followed" | "changed" | "skipped";
export type Meal = { meal_key: string; meal_name: string };
export type MealLog = { meal_key: string; logged_on: string; result: MealResult; note: string; meal_name?: string | null };
export type MealChange = { date: string; result: MealResult | null; note: string };
type Tracking = {
  available: true;
  title: string;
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

export function mealPath(trackingPath: string, mealKey: string) {
  return `${trackingPath}/${encodeURIComponent(mealKey)}`;
}

export function saveMealLog(path: string, input: MealChange) {
  return putLatest(path + "/log", input, JSON.stringify(["meal-log", path, input.date]));
}

export function nutritionTrackingOptions(path: string, viewerId?: string, chosenPlan = "", weeksAgo = 0) {
  return queryOptions({
    queryKey: ["nutrition-tracking", viewerId, path, chosenPlan, weeksAgo],
    enabled: !!viewerId,
    queryFn: () => api.get<Tracking | { available: false }>(
      `${path}?${new URLSearchParams({ weeks_ago: String(weeksAgo), ...(chosenPlan ? { plan_id: chosenPlan } : {}) })}`
    ),
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}
