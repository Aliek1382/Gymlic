"use client";

import { Dumbbell, Lock } from "lucide-react";

import { workoutSessionAnchor } from "@/features/athletes/hooks/use-plan-focus";
import { useWeeklyWorkout } from "@/features/athletes/hooks/use-weekly-workout";
import { useWorkoutPlanDays } from "@/features/athletes/hooks/use-workout-plan-days";
import { parsePlanDescription, structuredDaysToSections } from "@/features/athletes/utils/workout-plan-parse";
import { getTodayWeekday } from "@/features/athletes/utils/workout-plan-weekday";
import { formatNumber } from "@/lib/persian";
import type { AthletePlanSummary } from "../../types/dashboard-types";
import { PlanSummaryCard } from "./plan-summary-card";
import { selectWorkoutSession } from "./workout-focus";

export function useWorkoutToday(plan: AthletePlanSummary | null | undefined) {
  const canRead = !!plan && !plan.invoice;
  const structured = plan?.builderMode === "structured";
  const days = useWorkoutPlanDays(canRead && structured ? plan.id : null);
  const weekly = useWeeklyWorkout(canRead);
  const summary = weekly.data && weekly.data.assignmentId === plan?.id ? weekly.data : null;
  const sections = structured ? structuredDaysToSections(days.data ?? []) : parsePlanDescription(plan?.description);
  const focus = summary && selectWorkoutSession(sections, summary.scheduledKeys, summary.doneKeys, getTodayWeekday());
  return {
    summary,
    focus,
    pending: canRead && (weekly.isPending || (structured && days.isPending)),
    failed: canRead && (weekly.isError || (structured && days.isError)),
    retry: () => { void weekly.refetch(); if (structured) void days.refetch(); },
  };
}

export function WorkoutTodayCard({ plan, workout }: {
  plan: AthletePlanSummary;
  workout: ReturnType<typeof useWorkoutToday>;
}) {
  if (plan.invoice) return (
    <PlanSummaryCard title="برنامهٔ تمرین" icon={Lock} action={{ href: "/workout", label: "مشاهدهٔ فاکتور تمرین" }}>
      <p className="font-medium">برنامه در انتظار پرداخت است</p>
      <p className="text-muted-foreground">{formatNumber(plan.invoice.amountToman)} تومان</p>
    </PlanSummaryCard>
  );

  const { focus, summary, pending, failed } = workout;
  const session = !pending && !failed ? focus?.session : undefined;
  const primary = !!session && !session.done;
  const title = session && focus?.state === "next" ? "جلسهٔ بعدی" : "تمرین امروز";
  const sessionLink = session ? `/workout#${workoutSessionAnchor(plan.id, session.index)}` : "/workout";
  const count = session?.section.rows.reduce((total, row) => total + (row.kind === "exercise" ? row.moves.length : 0), 0) ?? 0;
  const action = {
    href: sessionLink,
    label: session?.done ? "مشاهدهٔ جلسه" : focus?.state === "today" && primary ? "باز کردن جلسهٔ امروز"
      : primary ? "باز کردن جلسهٔ بعدی" : "مشاهدهٔ برنامهٔ تمرین",
  };

  return (
    <PlanSummaryCard title={title} icon={Dumbbell} primary={primary} action={action}>
      {pending ? <p role="status" className="text-muted-foreground">در حال دریافت جلسه‌های تمرین…</p>
        : failed ? <p className="text-muted-foreground">
          وضعیت جلسه‌ها بارگذاری نشد.{" "}
          <button type="button" className="underline" onClick={workout.retry}>تلاش دوباره</button>
        </p>
        : session ? <>
          <p className="font-medium">{session.section.heading || plan.title}</p>
          {(session.done || count > 0) && <p className="text-muted-foreground">
            {[session.done && "انجام شد", count > 0 && `${formatNumber(count)} حرکت`].filter(Boolean).join(" · ")}
          </p>}
        </>
        : <p className="font-medium">
          {focus?.state === "rest" ? "امروز روز استراحت است."
            : focus?.state === "week-done" ? "جلسه‌های این هفته کامل شد."
            : "جلسه‌ای با زمان مشخص برای امروز ثبت نشده."}
        </p>}
      {!!summary?.sessionsPerWeek && (
        <p className="text-xs text-muted-foreground" aria-live="polite">
          این هفته · {formatNumber(summary.doneThisWeek)} از {formatNumber(summary.sessionsPerWeek)} جلسه انجام شده
        </p>
      )}
    </PlanSummaryCard>
  );
}
