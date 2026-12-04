"use client";

import { downloadCsv } from "@/lib/download-csv";
import { Button } from "@/components/ui/button";
import { addWorkoutDays, workoutToday } from "@/features/athletes/utils/workout-period";
import { JalaliDateField } from "@/components/ui/jalali-date-field";
import { formatNumber } from "@/lib/persian";
import { REVENUE_CATEGORY_LABEL } from "../constants/revenue";
import { useState } from "react";
import dynamic from "next/dynamic";

import {
  ChartCardSkeleton,
  TableCardSkeleton,
} from "@/features/dashboard/components/shared/dashboard-skeleton";
import { ErrorState } from "@/features/dashboard/components/shared/error-state";
import { useRevenueSeries } from "@/features/dashboard/hooks/use-revenue-series";
import { useRevenueEntries } from "../hooks/use-revenue-entries";
import { RevenueFormDialog } from "./revenue-form-dialog";
import { useAuthContext } from "@/features/authentication/hooks/use-auth-context";
import { ClubExpensesPanel } from "./club-expenses-panel";
import { RevenueLog } from "./revenue-log";
import { RevenueSummaryCards } from "./revenue-summary-cards";

// Code-split out of the page bundle: recharts is heavy and can't measure
// itself during server rendering anyway.
const RevenueChart = dynamic(
  () =>
    import("@/features/dashboard/components/club/revenue-chart").then(
      (m) => m.RevenueChart
    ),
  { ssr: false, loading: () => <ChartCardSkeleton /> }
);

/** The club's own income: what came in, from whom, and the monthly trend. */
export function ClubRevenueSection({ clubId }: { clubId: string }) {
  const [range, setRange] = useState("6");
  const series = useRevenueSeries(clubId, Number(range));
  const entries = useRevenueEntries(clubId);
  const { data: auth } = useAuthContext();
  const [period, setPeriod] = useState<{ from: string; to: string } | null>(null);
  const [category, setCategory] = useState("all");
  const periodEntries = (entries.data ?? []).filter(entry =>
    !period || (entry.occurredOn >= period.from && entry.occurredOn <= period.to));
  const filtered = periodEntries.filter(entry => category === "all" || entry.category === category);
  const total = filtered.reduce((sum, entry) => sum + entry.amount, 0);

  return (
    <div className="space-y-6">
      <RevenueSummaryCards clubId={clubId} />

      {series.isLoading ? (
        <ChartCardSkeleton />
      ) : series.isError ? (
        <ErrorState message="خطا در دریافت نمودار درآمد" />
      ) : (
        <RevenueChart
          data={series.data ?? []}
          range={range}
          onRangeChange={setRange}
        />
      )}

      <div className="space-y-3 rounded-xl border p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="grid gap-1 text-sm">
            نوع دریافتی
            <select className="rounded-lg border bg-background p-2" value={category} onChange={event => setCategory(event.target.value)}>
              <option value="all">همهٔ دریافتی‌ها</option>
              {Object.entries(REVENUE_CATEGORY_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setPeriod(period ? null : { from: addWorkoutDays(workoutToday(), -29), to: workoutToday() })}>
              {period ? "همهٔ تاریخ‌ها" : "انتخاب بازه"}
            </Button>
            <RevenueFormDialog clubId={clubId} />
          </div>
        </div>
        {period && <div className="grid gap-3 sm:grid-cols-2">
          <JalaliDateField id="revenue-from" label="از تاریخ" value={period.from}
            onChange={from => setPeriod({ from, to: from > period.to ? from : period.to })} />
          <JalaliDateField id="revenue-to" label="تا تاریخ" value={period.to}
            onChange={to => setPeriod({ from: to < period.from ? to : period.from, to })} />
        </div>}
        {entries.isSuccess && <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">جمع دریافتی فیلترشده: {formatNumber(total)} تومان · {formatNumber(filtered.length)} مورد</p>
          <Button type="button" variant="outline" disabled={!filtered.length}
            onClick={() => downloadCsv("gymlic-club-revenue.csv", [
              ["تاریخ میلادی", "نوع دریافتی", "عضو", "مبلغ (تومان)", "یادداشت"],
              ...filtered.map(entry => [entry.occurredOn, REVENUE_CATEGORY_LABEL[entry.category], entry.memberName, entry.amount, entry.note]),
            ])}>خروجی دریافتی‌ها</Button>
        </div>}
      </div>

      {entries.isLoading ? (
        <TableCardSkeleton />
      ) : entries.isError ? (
        <ErrorState message="خطا در دریافت تاریخچه‌ی دریافتی‌ها" />
      ) : !filtered.length && (period || category !== "all") ? (
        <p className="text-sm text-muted-foreground">برای فیلترهای انتخاب‌شده دریافتی ثبت نشده است.</p>
      ) : (
        <RevenueLog clubId={clubId} entries={filtered} />
      )}
      {auth?.activeMembership?.role === "owner" && <ClubExpensesPanel clubId={clubId} period={period}
        income={entries.isSuccess ? periodEntries.reduce((sum, entry) => sum + entry.amount, 0) : undefined} />}
    </div>
  );
}
