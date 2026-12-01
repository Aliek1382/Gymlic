"use client";

import { CalendarDays, ClipboardList, CreditCard, PauseCircle } from "lucide-react";

import { CoachMessageCard } from "@/features/messages";
import { ProgressDashboardWidget } from "@/features/progress";
import { useFeatureCheck } from "@/features/site-settings";
import { VerifiedTrainerBadge } from "@/features/trainer-resume/components/verified-badge";
import { todayIso } from "@/lib/iso-date";
import { formatPersianDate } from "@/lib/persian";
import { useAthleteDashboard } from "../../hooks/use-athlete-dashboard";
import { DashboardSkeleton } from "../shared/dashboard-skeleton";
import { ErrorState } from "../shared/error-state";
import { NutritionTodayCard } from "./nutrition-today-card";
import { PlanSummaryCard } from "./plan-summary-card";
import { useWorkoutToday, WorkoutTodayCard } from "./workout-today-card";

export function AthleteDashboard({
  athleteId, athleteName, trainerName, trainerVerified, hasTrainer, clubName,
}: {
  athleteId: string;
  athleteName: string;
  trainerName: string | null;
  trainerVerified?: boolean;
  hasTrainer: boolean;
  clubName?: string;
}) {
  const dashboard = useAthleteDashboard(athleteId);
  const workout = useWorkoutToday(dashboard.data?.todaysWorkout);
  const isEnabled = useFeatureCheck();

  if (dashboard.isLoading) return <DashboardSkeleton />;
  if (dashboard.isError || !dashboard.data) {
    return <ErrorState message="بارگذاری اطلاعات داشبورد با خطا مواجه شد." onRetry={() => void dashboard.refetch()} />;
  }

  const { todaysWorkout, suspendedTrainers } = dashboard.data;
  const nutritionPlan = isEnabled("nutrition") ? dashboard.data.nutritionPlan : null;
  const canOpenWorkout = !!workout.focus?.session && !workout.focus.session.done && !workout.pending && !workout.failed;

  return (
    <div className="mx-auto max-w-5xl space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="space-y-1">
          <h1 className="text-xl font-bold sm:text-2xl">سلام، {athleteName}</h1>
          {trainerName && <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            مربی شما · {trainerName}
            {trainerVerified && <VerifiedTrainerBadge compact className="bg-transparent px-0" />}
          </p>}
        </div>
        <time dateTime={todayIso()} className="flex items-center gap-1.5 text-xs text-muted-foreground sm:text-sm">
          <CalendarDays aria-hidden="true" className="size-4" />
          {formatPersianDate(new Date())}
        </time>
      </div>

      {suspendedTrainers.length > 0 && (
        <div className="flex gap-2.5 rounded-xl border border-warning/30 bg-warning-muted p-3 text-sm">
          <PauseCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>همکاری با {suspendedTrainers.join("، ")} تا تمدید اشتراک مربی متوقف است. برنامه‌های قبلی در دسترس‌اند.</p>
        </div>
      )}

      {todaysWorkout || nutritionPlan ? (
        <section aria-label="برنامه‌های روزانه" className={todaysWorkout && nutritionPlan ? "grid gap-3 lg:grid-cols-2" : undefined}>
          {todaysWorkout && <WorkoutTodayCard plan={todaysWorkout} workout={workout} />}
          {nutritionPlan && <NutritionTodayCard plan={nutritionPlan} athleteId={athleteId} primary={!canOpenWorkout} />}
        </section>
      ) : hasTrainer ? (
        <PlanSummaryCard title="برنامه‌های من" icon={ClipboardList}
          action={isEnabled("messages") && !suspendedTrainers.length ? { href: "/messages", label: "پیام به مربی" } : undefined}>
          <p className="text-muted-foreground">هنوز برنامهٔ فعالی برای امروز نداری.</p>
        </PlanSummaryCard>
      ) : (
        <PlanSummaryCard title="عضویت باشگاه" icon={CreditCard} action={{ href: "/membership", label: "مشاهدهٔ عضویت" }}>
          <p className="font-medium">{clubName || "عضویت من"}</p>
          <p className="text-muted-foreground">برنامهٔ فعالی برایت ثبت نشده است.</p>
        </PlanSummaryCard>
      )}

      {isEnabled("progress") && <ProgressDashboardWidget athleteId={athleteId} />}
      {hasTrainer && isEnabled("messages") && <CoachMessageCard />}
    </div>
  );
}
