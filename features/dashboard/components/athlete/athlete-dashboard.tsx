"use client";

import { hasQueryError, isNetworkError } from "@/lib/api/api-error";
import { Apple, Dumbbell, PauseCircle } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";

import dynamic from "next/dynamic";
import { CoachMessageCard } from "@/features/messages/components/coach-message-card";
import { useFeatureCheck } from "@/features/site-settings";
import type { AthleteDashboardData } from "../../types/dashboard-types";
import { WelcomeSection } from "../shared/welcome-section";
import { DashboardSkeleton } from "../shared/dashboard-skeleton";
import { ErrorState } from "../shared/error-state";
import { PlanSummaryCard } from "./plan-summary-card";
import { StreakCard } from "./streak-card";

const ProgressDashboardWidget = dynamic(
  () => import("@/features/progress/components/progress-dashboard-widget").then(m => m.ProgressDashboardWidget),
  { ssr: false, loading: () => <div className="min-h-40" aria-hidden /> }
);

export function AthleteDashboard({
  athleteId,
  athleteName,
  trainerName,
  trainerVerified = false,
  dashboard,
}: {
  athleteId: string;
  athleteName: string;
  trainerName: string | null;
  trainerVerified?: boolean;
  dashboard: UseQueryResult<AthleteDashboardData>;
}) {
  const isEnabled = useFeatureCheck();

  if (dashboard.isLoading) {
    return <DashboardSkeleton />;
  }

  if (hasQueryError(dashboard) || !dashboard.data) {
    return <ErrorState message={isNetworkError(dashboard.error) ? "نسخهٔ آفلاین داشبورد هنوز آماده نیست. پس از اتصال، اطلاعات خودکار دریافت می‌شود." : "بارگذاری اطلاعات داشبورد با خطا مواجه شد."} />;
  }

  return (
    <div className="space-y-6">
      <WelcomeSection
        name={athleteName}
        subtitle="برنامه امروز و پیشرفت خودت را اینجا ببین."
        trainerName={trainerName}
        trainerVerified={trainerVerified}
      />

      {dashboard.data.suspendedTrainers.length > 0 && (
        <div className="flex gap-3 rounded-2xl border border-warning/30 bg-warning-muted p-4 text-sm">
          <PauseCircle className="mt-0.5 size-5 shrink-0 text-warning" />
          <p className="text-muted-foreground">
            همکاری شما با {dashboard.data.suspendedTrainers.join("، ")} به‌خاطر پایان اشتراک مربی موقتاً متوقف
            است. برنامه‌های قبلی را می‌بینید، ولی برنامه و پیام تازه تا تمدید اشتراک مربی ارسال نمی‌شود.
          </p>
        </div>
      )}

      <StreakCard
        athleteId={athleteId}
        todaysWorkout={dashboard.data.todaysWorkout}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PlanSummaryCard
          title="برنامه تمرینی امروز"
          icon={Dumbbell}
          plan={dashboard.data.todaysWorkout}
          emptyTitle="برنامه تمرینی فعالی ندارید."
          emptyDescription="مربی شما به‌زودی یک برنامه تمرینی برایتان تنظیم می‌کند."
          planKind="workout"
        />
        {isEnabled("nutrition") && (
          <PlanSummaryCard
            title="برنامه غذایی"
            icon={Apple}
            plan={dashboard.data.nutritionPlan}
            emptyTitle="برنامه غذایی فعالی ندارید."
            emptyDescription="مربی شما به‌زودی یک برنامه غذایی برایتان تنظیم می‌کند."
            planKind="nutrition"
          />
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {isEnabled("progress") && <ProgressDashboardWidget athleteId={athleteId} />}
        {isEnabled("messages") && <CoachMessageCard currentUserId={athleteId} />}
      </div>
    </div>
  );
}
