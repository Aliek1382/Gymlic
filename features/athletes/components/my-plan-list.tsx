"use client";

import { Apple, CheckCircle2, Download, Dumbbell } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { hasQueryError, isNetworkError } from "@/lib/api/api-error";
import { formatPersianDate } from "@/lib/persian";
import { getErrorMessage } from "@/lib/get-error-message";
import { cn } from "@/lib/utils";
import { parseIsoDate } from "@/lib/iso-date";
import { LockedPlanCard } from "@/features/invoices/components/locked-plan-card";
import { EmptyState } from "@/features/dashboard/components/shared/empty-state";
import { useCompletePlan } from "../hooks/use-complete-plan";
import { useMyPlans } from "../hooks/use-my-plans";
import { usePlanPrint } from "../hooks/use-plan-print";
import { nutritionPlanMealsKey } from "../hooks/use-nutrition-plan-meals";
import { workoutPlanDaysKey } from "../hooks/use-workout-plan-days";
import { PlanComments } from "./plan-comments";
import { PlanPrintArea } from "./plan-print-area";
import { WorkoutReminder } from "./workout-reminder";
import { NutritionTracking } from "./nutrition-tracking";
import { PlanSections } from "./plan-sections";
import type { PlanKind } from "../types/athlete-types";
import type { NutritionPlanMeal } from "../types/nutrition-plan-builder-types";
import type { WorkoutPlanDay } from "../types/workout-plan-builder-types";
import { useWorkoutToday } from "../hooks/use-workout-today";
import { WORKOUT_SCHEDULE_LABEL, workoutIsInEffect } from "../utils/workout-period";

// Icon components can't cross the Server -> Client Component boundary as a
// prop (only serializable values can), so it's picked here from `kind`
// rather than being passed in from the (server) page.
const ICON_BY_KIND = { workout: Dumbbell, nutrition: Apple } as const;

export function MyPlanList({
  kind,
  emptyTitle,
  emptyDescription,
  currentUserId,
  athleteName,
  athleteBirthDate,
  athleteAvatarUrl,
  trainerName,
  trainerAvatarUrl,
}: {
  kind: PlanKind;
  emptyTitle: string;
  emptyDescription: string;
  currentUserId: string;
  athleteName?: string | null;
  athleteBirthDate?: string | null;
  athleteAvatarUrl?: string | null;
  trainerName?: string | null;
  trainerAvatarUrl?: string | null;
}) {
  const today = useWorkoutToday(kind === "workout");
  const plans = useMyPlans(kind);
  const completePlan = useCompletePlan(kind);
  const { plan: printingPlan, printPlan } = usePlanPrint();
  const queryClient = useQueryClient();

  async function handleComplete(planId: string) {
    try {
      await completePlan.mutateAsync(planId);
      toast.success("این برنامه به‌عنوان تکمیل‌شده علامت خورد.");
    } catch (error) {
      toast.error(getErrorMessage(error, "ثبت تکمیل برنامه با خطا مواجه شد."));
    }
  }

  if (plans.isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (hasQueryError(plans) || !plans.data) {
    return (
      <Card className="p-4 text-sm text-muted-foreground">
        {isNetworkError(plans.error)
          ? "این برنامه‌ها روی دستگاه ذخیره نشده‌اند. پس از اتصال، خودکار دریافت می‌شوند."
          : "دریافت برنامه‌ها با خطا مواجه شد."}
      </Card>
    );
  }

  if (plans.data.length === 0) {
    return (
      <Card className="py-5">
        <EmptyState
          icon={ICON_BY_KIND[kind]}
          title={emptyTitle}
          description={emptyDescription}
        />
      </Card>
    );
  }

  // The most recently assigned plan that's actually in effect (not a draft,
  // not already completed/cancelled) — this is "what the athlete should be
  // doing right now," and shifts automatically the moment a newer active
  // plan is saved, since it's derived from assignedAt rather than tracked
  // as separate state.
  const latestPlanId = plans.data.find((plan) =>
    plan.status === "active" && workoutIsInEffect(plan.workoutSchedule, today))?.id;
  const visiblePlans = kind === "workout"
    ? [...plans.data].sort((a, b) => Number(b.id === latestPlanId) - Number(a.id === latestPlanId))
    : plans.data;

  return (
    <div className="space-y-3">
      {visiblePlans.map((plan) => (
        <Card
          key={plan.id}
          className={cn(
            "gap-2 py-5",
            plan.id === latestPlanId && "border-primary ring-1 ring-primary/30"
          )}
        >
          <CardContent className="space-y-3">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="font-medium text-foreground">{plan.title}</p>
              <p className="text-xs text-muted-foreground">
                {plan.workoutSchedule
                  ? `${WORKOUT_SCHEDULE_LABEL[plan.workoutSchedule.mode]} · شروع ${formatPersianDate(parseIsoDate(plan.workoutSchedule.startsOn))}`
                  : formatPersianDate(new Date(plan.assignedAt))}
              </p>
            </div>
            {plan.locked && plan.invoice ? (
              <LockedPlanCard invoice={plan.invoice} />
            ) : (
              <PlanSections
                planId={plan.id}
                description={plan.description}
                kind={kind}
                isActivePlan={plan.id === latestPlanId}
                dayLogging={kind === "workout"}
                builderMode={plan.builderMode}
                schedule={plan.workoutSchedule}
                athleteView
              />
            )}
            {kind === "workout" && plan.id === latestPlanId && !plan.locked && (
              <WorkoutReminder userId={currentUserId} planId={plan.id} />
            )}
            {kind === "nutrition" && plan.id === latestPlanId && !plan.locked && (
              <NutritionTracking planId={plan.id} viewerId={currentUserId} />
            )}
            <div className="flex flex-wrap items-center gap-2">
              {plan.id === latestPlanId && (
                <Badge variant="info">آخرین برنامه</Badge>
              )}
              {plan.status === "active" && plan.workoutSchedule && !workoutIsInEffect(plan.workoutSchedule, today) && (
                <Badge variant="secondary">{plan.workoutSchedule.startsOn > today ? "شروع در آینده" : "پایان دوره"}</Badge>
              )}
              {plan.status === "completed" && (
                <Badge variant="success">تکمیل‌شده</Badge>
              )}
              {plan.locked && <Badge variant="warning">قفل تا پرداخت</Badge>}
              {plan.status === "active" && !plan.locked && workoutIsInEffect(plan.workoutSchedule, today) && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={completePlan.isPending}
                  onClick={() => handleComplete(plan.id)}
                >
                  <CheckCircle2 />
                  این برنامه تمام شد
                </Button>
              )}
              {!plan.locked && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  printPlan({
                    kind,
                    title: plan.title,
                    description: plan.description,
                    assignedAt: plan.assignedAt,
                    athleteName: athleteName ?? undefined,
                    athleteBirthDate,
                    athleteAvatarUrl,
                    trainerName: trainerName ?? undefined,
                    trainerAvatarUrl,
                    builderMode: plan.builderMode,
                    structuredDays: queryClient.getQueryData<WorkoutPlanDay[]>(
                      workoutPlanDaysKey(plan.id)
                    ),
                    structuredMeals: queryClient.getQueryData<NutritionPlanMeal[]>(
                      nutritionPlanMealsKey(plan.id)
                    ),
                  })
                }
              >
                <Download />
                دانلود PDF
              </Button>
              )}
            </div>
            <CollapsibleSection title="گفتگو درباره این برنامه">
              <PlanComments
                kind={kind}
                assignmentId={plan.id}
                currentUserId={currentUserId}
              />
            </CollapsibleSection>
          </CardContent>
        </Card>
      ))}

      <PlanPrintArea plan={printingPlan} />
    </div>
  );
}
