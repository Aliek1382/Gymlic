"use client";

import Link from "next/link";
import { ChevronLeft, TrendingUp } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatNumber, formatShortPersianDate } from "@/lib/persian";
import { useMeasurements } from "../hooks/use-measurements";
import type { MeasurementEntry } from "../types/progress-types";
import { getLatestKnownHeight } from "../utils/bmi";
import { MeasurementFormDialog } from "./measurement-form-dialog";
import { useProgressGoals } from "./progress-goals";
import { QuickWeightEntry } from "./quick-weight-entry";

const metrics = [
  { key: "weightKg", label: "وزن", unit: "کیلوگرم", goal: "weight" },
  { key: "bodyFatPercent", label: "درصد چربی", unit: "٪", goal: null },
  { key: "waistCm", label: "دور کمر", unit: "سانتی‌متر", goal: "waist" },
  { key: "chestCm", label: "دور سینه", unit: "سانتی‌متر", goal: "chest" },
] as const;

const number = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 });

function metricSummary(entries: MeasurementEntry[], metric: (typeof metrics)[number]) {
  const withValue = entries.filter(entry => entry[metric.key] !== null);
  const latest = withValue.at(-1);
  const previous = withValue.at(-2);
  const value = latest?.[metric.key] ?? null;
  const previousValue = previous?.[metric.key] ?? null;
  if (!latest || value === null) return [];
  return [{
    ...metric, value, date: latest.recordedAt,
    change: previousValue === null ? null : Number((value - previousValue).toFixed(2)),
  }];
}

function formatMetric(value: number, unit: string) {
  return `${number.format(value)}${unit === "٪" ? "" : " "}${unit}`;
}

export function ProgressDashboardWidget({ athleteId }: { athleteId: string }) {
  const measurements = useMeasurements(athleteId);
  const goals = useProgressGoals(athleteId);
  const goalsData = goals.data?.available ? goals.data : null;
  const goal = goalsData?.items.find(item => item.percent !== 100 && (!item.due_on || item.due_on >= goalsData.today));

  if (measurements.isPending) return <Skeleton className="h-36 w-full rounded-2xl" aria-label="در حال دریافت پیشرفت" />;

  const entries = measurements.data ?? [];
  const summaries = metrics.flatMap(metric => metricSummary(entries, metric)).sort((a, b) => {
    const relevant = Number(b.goal === goal?.metric) - Number(a.goal === goal?.metric);
    return relevant || new Date(b.date).getTime() - new Date(a.date).getTime();
  }).slice(0, goal?.metric === "performance" ? 1 : 2);
  const hasWeight = summaries.some(summary => summary.key === "weightKg");
  const needsGoalMeasurement = !!goal && goal.metric !== "performance" && !summaries.some(summary => summary.goal === goal.metric);

  return (
    <Card className="gap-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <TrendingUp aria-hidden="true" className="size-5 text-primary" />
          پیشرفت اخیر
        </h2>
        <Link href="/progress" className="inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-medium text-primary hover:underline">
          مشاهدهٔ روند
          <ChevronLeft aria-hidden="true" className="size-4" />
        </Link>
      </div>

      {goal && <div className="space-y-1 rounded-xl bg-primary/8 px-3 py-2 text-sm">
        <p className="font-medium">هدف فعلی · {goal.exercise_name || metrics.find(metric => metric.goal === goal.metric)?.label || "عملکرد تمرینی"}</p>
        <p className="text-muted-foreground">
          {goal.percent !== null ? `${formatNumber(goal.percent)}٪ مسیر طی شده`
            : goal.metric === "performance" ? "منتظر ثبت ست با تعداد تکرار هدف" : "منتظر اندازه‌گیری تازه"}
        </p>
      </div>}

      {!!summaries.length && <dl className="grid gap-2 sm:grid-cols-2">
        {summaries.map(summary => (
          <div key={summary.key} className="space-y-1 rounded-xl border border-border px-3 py-2.5">
            <dt className="text-sm text-muted-foreground">{summary.label}</dt>
            <dd className="font-semibold">{formatMetric(summary.value, summary.unit)}</dd>
            <dd className="text-xs text-muted-foreground">
              <time dateTime={summary.date}>{formatShortPersianDate(new Date(summary.date))}</time>
              {summary.change !== null && (summary.change === 0 ? " · بدون تغییر نسبت به ثبت قبلی"
                : ` · ${summary.change < 0 ? "کاهش" : "افزایش"} ${formatMetric(Math.abs(summary.change), summary.unit)}`)}
            </dd>
          </div>
        ))}
      </dl>}

      {measurements.isError ? <p className="text-sm text-muted-foreground">
        اندازه‌گیری‌ها بارگذاری نشدند.{" "}
        <button type="button" className="underline" onClick={() => void measurements.refetch()}>تلاش دوباره</button>
      </p> : (needsGoalMeasurement || (!summaries.length && goal?.metric !== "performance")) ? (
        <div className="space-y-2">
          {!goal && <p className="text-sm text-muted-foreground">برای دیدن روند، اولین اندازه‌گیری‌ات را ثبت کن.</p>}
          <MeasurementFormDialog athleteId={athleteId} latestKnownHeight={getLatestKnownHeight(entries)} />
        </div>
      ) : hasWeight && (!goal || goal.metric === "weight") && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer py-2 font-medium text-primary">ثبت سریع وزن</summary>
          <div className="mt-1 max-w-md"><QuickWeightEntry athleteId={athleteId} /></div>
        </details>
      )}
    </Card>
  );
}
