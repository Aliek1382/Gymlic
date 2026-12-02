import { dateFromKey, toDateKey } from "./workout-plan-weekday";

export type WorkoutSchedule = {
  mode: "weekly" | "four_week";
  startsOn: string;
  release: "all" | "weekly" | "daily";
};

export type WorkoutScheduleRow = {
  schedule_mode?: WorkoutSchedule["mode"] | null;
  starts_on?: string | null;
  release_mode?: WorkoutSchedule["release"];
};

export function readWorkoutSchedule(row: WorkoutScheduleRow): WorkoutSchedule | null {
  return row.schedule_mode && row.starts_on
    ? { mode: row.schedule_mode, startsOn: row.starts_on, release: row.release_mode ?? "all" }
    : null;
}

const tehranDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tehran",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function workoutToday(): string {
  return tehranDate.format(new Date());
}

export function addWorkoutDays(date: string, days: number): string {
  const result = dateFromKey(date);
  result.setDate(result.getDate() + days);
  return toDateKey(result);
}

export function workoutWeek(schedule: WorkoutSchedule, today: string): number {
  const diff = (Date.parse(today) - Date.parse(schedule.startsOn)) / 86_400_000;
  return diff < 0 ? 0 : 1 + Math.floor(diff / 7);
}

export function workoutIsInEffect(schedule: WorkoutSchedule | null | undefined, today: string): boolean {
  if (!schedule) return true;
  const week = workoutWeek(schedule, today);
  return week >= 1 && (schedule.mode === "weekly" || week <= 4);
}

export function currentWorkoutPlanId(plans: readonly {
  id: string;
  status: string;
  assignedAt: string;
  workoutSchedule?: WorkoutSchedule | null;
}[], today: string): string | undefined {
  return plans.filter((plan) => plan.status === "active" && workoutIsInEffect(plan.workoutSchedule, today))
    .sort((a, b) => {
      const startA = a.workoutSchedule?.startsOn ?? a.assignedAt.slice(0, 10);
      const startB = b.workoutSchedule?.startsOn ?? b.assignedAt.slice(0, 10);
      return startB.localeCompare(startA) || b.assignedAt.localeCompare(a.assignedAt) || b.id.localeCompare(a.id);
    })[0]?.id;
}

export const WORKOUT_SCHEDULE_LABEL = {
  weekly: "الگوی هفتگی تکرارشونده",
  four_week: "دورهٔ چهار‌هفته‌ای",
} as const;
