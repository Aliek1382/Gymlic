"use client";

import { Apple, Lock } from "lucide-react";

import { useNutritionTracking } from "@/features/athletes/hooks/use-nutrition-tracking";
import { mealTrackingAnchor } from "@/features/athletes/hooks/use-plan-focus";
import { formatNumber } from "@/lib/persian";
import type { AthletePlanSummary } from "../../types/dashboard-types";
import { PlanSummaryCard } from "./plan-summary-card";

export function NutritionTodayCard({ plan, athleteId, primary }: {
  plan: AthletePlanSummary;
  athleteId: string;
  primary: boolean;
}) {
  const { query } = useNutritionTracking({ planId: plan.id, viewerId: plan.invoice ? undefined : athleteId });

  if (plan.invoice) return (
    <PlanSummaryCard title="برنامهٔ غذایی" icon={Lock} action={{ href: "/nutrition", label: "مشاهدهٔ فاکتور تغذیه" }}>
      <p className="font-medium">برنامه در انتظار پرداخت است</p>
      <p className="text-muted-foreground">{formatNumber(plan.invoice.amountToman)} تومان</p>
    </PlanSummaryCard>
  );

  const tracking = query.data?.available && query.data.dates.includes(query.data.today) ? query.data : null;
  const logged = new Set(tracking?.logs.filter(log => log.logged_on === tracking.today).map(log => log.meal_key));
  const pendingMeal = tracking?.meals.find(meal => !logged.has(meal.meal_key));
  const recorded = tracking?.meals.filter(meal => logged.has(meal.meal_key)).length ?? 0;
  const total = tracking?.meals.length ?? 0;
  const hasTracking = total > 0 && !query.isError;
  const action = hasTracking ? {
    href: `/nutrition#${mealTrackingAnchor(plan.id, pendingMeal?.meal_key)}`,
    label: pendingMeal ? "ثبت وعده" : "مشاهدهٔ ثبت‌های امروز",
  } : { href: "/nutrition", label: "مشاهدهٔ برنامهٔ غذایی" };

  return (
    <PlanSummaryCard title="تغذیهٔ امروز" icon={Apple} primary={primary && hasTracking && !!pendingMeal} action={action}>
      {query.isPending ? <p role="status" className="text-muted-foreground">در حال دریافت وعده‌های امروز…</p>
        : query.isError ? <p className="text-muted-foreground">
          وضعیت وعده‌ها بارگذاری نشد.{" "}
          <button type="button" className="underline" onClick={() => void query.refetch()}>تلاش دوباره</button>
        </p>
        : hasTracking ? <>
          <p className="font-medium" aria-live="polite">{formatNumber(recorded)} از {formatNumber(total)} وعده ثبت شده</p>
          <p className="text-muted-foreground">{pendingMeal ? `ثبت‌نشده · ${pendingMeal.meal_name}` : "ثبت وعده‌های امروز کامل شد."}</p>
        </> : <p className="font-medium">{plan.title}</p>}
    </PlanSummaryCard>
  );
}
