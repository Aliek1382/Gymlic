"use client";

import { Flame } from "lucide-react";

import { Card, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { toPersianDigits } from "@/lib/persian";
import { useTrainingHistory } from "@/features/athletes/hooks/use-training-history";
import { useWeeklyWorkout } from "@/features/athletes/hooks/use-weekly-workout";
import { STREAK_MIN_SESSIONS, computeWeekStreak } from "@/features/athletes/utils/streak";
import type { AthletePlanSummary } from "../../types/dashboard-types";

// Matches the window the trainer's per-athlete calendar and the athlete's own
// /progress page use, so the streak shown here never disagrees with either.
const STREAK_WEEKS = 12;

// The trainer's athlete list already surfaces this streak at a glance; the
// athlete themself — who this is actually meant to motivate — previously had
// to open /progress to see it. This mirrors that same badge on their own
// dashboard home.
export function StreakCard({
  athleteId,
  todaysWorkout,
}: {
  athleteId: string;
  todaysWorkout: AthletePlanSummary | null;
}) {
  const history = useTrainingHistory(athleteId, STREAK_WEEKS);
  const weekly = useWeeklyWorkout(Boolean(todaysWorkout));

  if (history.isLoading) {
    return <Skeleton className="h-28 w-full rounded-2xl" />;
  }

  const streak = computeWeekStreak(history.data ?? []);

  const sessionsPerWeek = weekly.data?.sessionsPerWeek ?? 0;
  const doneThisWeek = weekly.data?.doneThisWeek ?? 0;
  const percent = weekly.data?.percent ?? 0;

  return (
    <Card className="gap-4 py-5">
      <div className="flex items-center gap-2 px-6">
        <Flame className="size-4 text-muted-foreground" />
        <CardTitle className="text-base">پایبندی شما</CardTitle>
      </div>

      <div className="space-y-3 px-6">
        {streak.current > 0 ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-primary/10 px-3 py-2">
            <Flame className="size-4 shrink-0 text-primary" />
            <span className="text-sm font-bold text-foreground">
              {toPersianDigits(streak.current)} هفته پیاپی
            </span>
            <span className="text-xs text-muted-foreground">
              {streak.best > streak.current
                ? `بهترین رکورد شما ${toPersianDigits(streak.best)} هفته بوده است.`
                : "این بهترین رکورد شماست."}
            </span>
          </div>
        ) : (
          <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
            هفته‌ای حداقل {toPersianDigits(STREAK_MIN_SESSIONS)} جلسه تمرین
            کنید تا استریک شما شروع شود.
          </p>
        )}

        {sessionsPerWeek > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">
              {toPersianDigits(doneThisWeek)} از {toPersianDigits(sessionsPerWeek)}{" "}
              جلسه‌ی این هفته
            </p>
            <Progress value={percent} aria-label="پایبندی تمرین این هفته" />
          </div>
        )}
      </div>
    </Card>
  );
}
