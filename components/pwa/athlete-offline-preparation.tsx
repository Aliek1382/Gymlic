"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { myPlansOptions } from "@/features/athletes/hooks/use-my-plans";
import { nutritionPlanMealsKey } from "@/features/athletes/hooks/use-nutrition-plan-meals";
import { workoutPlanDaysKey } from "@/features/athletes/hooks/use-workout-plan-days";
import { exerciseLogsOptions } from "@/features/athletes/services/exercise-log-service";
import { nutritionTrackingOptions } from "@/features/athletes/services/nutrition-tracking-service";
import { weeklyCheckinsOptions } from "@/features/questionnaires/services/weekly-checkin-service";
import { listNutritionPlanMeals } from "@/features/athletes/services/nutrition-plan-builder-service";
import { listWorkoutPlanDays } from "@/features/athletes/services/workout-plan-builder-service";
import type { PlanKind } from "@/features/athletes/types/athlete-types";
import { workoutIsInEffect, workoutToday } from "@/features/athletes/utils/workout-period";
import { listMeasurements } from "@/features/progress/services/progress-service";
import { useFeatureCheck } from "@/features/site-settings";
import { getToken } from "@/lib/api/client";
import { isAndroidApp } from "@/lib/native-session";
import { isViewAsTab } from "@/lib/view-as";

export function AthleteOfflinePreparation({ athleteId }: { athleteId: string }) {
  const client = useQueryClient();
  const native = isAndroidApp();
  const isEnabled = useFeatureCheck();
  const nutrition = isEnabled("nutrition");
  const progress = isEnabled("progress");
  const questionnaires = isEnabled("questionnaires");

  useEffect(() => {
    if (isViewAsTab()) return;
    const token = getToken();
    if (!token) return;
    let active = true;

    const canPrepare = () => active && navigator.onLine && getToken() === token;
    const prepareShells = () => {
      if (!native && canPrepare()) {
        navigator.serviceWorker?.controller?.postMessage({ type: "PREPARE_OFFLINE_SHELLS", audience: "athlete" });
      }
    };
    const prepare = () => {
      if (!canPrepare()) return;
      prepareShells();

      async function preparePlan(kind: PlanKind) {
        const plans = await client.fetchQuery({ ...myPlansOptions(kind), staleTime: 60_000 });
        if (!canPrepare()) return;
        const plan = plans.find((entry) =>
          entry.status === "active" && workoutIsInEffect(entry.workoutSchedule, workoutToday())
        );
        if (!plan || plan.locked) return;
        if (kind === "nutrition") {
          void client.prefetchQuery(nutritionTrackingOptions(`/plans/nutrition/${plan.id}/tracking`, athleteId));
        }
        if (plan.builderMode !== "structured") return;
        if (kind === "workout") {
          await client.prefetchQuery({
            queryKey: workoutPlanDaysKey(plan.id),
            queryFn: () => listWorkoutPlanDays(plan.id),
          });
        } else {
          await client.prefetchQuery({
            queryKey: nutritionPlanMealsKey(plan.id),
            queryFn: () => listNutritionPlanMeals(plan.id),
          });
        }
      }

      const requests = [preparePlan("workout"), client.prefetchQuery(exerciseLogsOptions(athleteId))];
      if (!native && nutrition) requests.push(preparePlan("nutrition"));
      if (!native && questionnaires) requests.push(client.prefetchQuery(weeklyCheckinsOptions(athleteId, false)));
      if (!native && progress) requests.push(client.prefetchQuery({
        queryKey: ["progress", "measurements", athleteId],
        queryFn: () => listMeasurements(athleteId),
      }));
      void Promise.allSettled(requests);
    };

    // Initial sign-in can finish before the new worker claims this page.
    prepare();
    navigator.serviceWorker?.addEventListener("controllerchange", prepareShells);
    window.addEventListener("online", prepare);
    return () => {
      active = false;
      navigator.serviceWorker?.removeEventListener("controllerchange", prepareShells);
      window.removeEventListener("online", prepare);
    };
  }, [athleteId, client, native, nutrition, progress, questionnaires]);

  return null;
}
