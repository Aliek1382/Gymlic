import { api, fullName, query, type ListResponse } from "@/lib/api/client";
import { downloadFile } from "@/lib/api/download-file";
import type { WeeklyWorkout } from "@/features/athletes/hooks/use-weekly-workout";
import type {
  AthleteProgressSummary,
  AthleteWeeklyAdherence,
  CompletedPlanEntry,
  TrainerCompletionRatesSummary,
  TrainerMonthlyStatsSummary,
} from "../types/report-types";

export async function getTrainerMonthlyStats(): Promise<TrainerMonthlyStatsSummary> {
  const data = await api.get<{
    athletes_count: number;
    workout_plans_this_month: number | null;
    nutrition_plans_this_month: number | null;
    locked?: boolean;
  }>("/reports/trainer/monthly-stats");

  return {
    athletesCount: data.athletes_count,
    workoutPlansThisMonth: data.workout_plans_this_month,
    nutritionPlansThisMonth: data.nutrition_plans_this_month,
    locked: data.locked ?? false,
  };
}

export async function listAthleteProgress(): Promise<AthleteProgressSummary[]> {
  const data = await api.get<
    ListResponse<{
      athlete_id: string;
      first_name: string | null;
      last_name: string | null;
      completed_count: number;
    }>
  >("/reports/trainer/athlete-progress");

  return data.items.map((row) => ({
    athleteId: row.athlete_id,
    name: fullName(row.first_name, row.last_name),
    completedCount: row.completed_count,
  }));
}

interface AdherenceResponse {
  athletes: {
    athlete_id: string;
    first_name: string | null;
    last_name: string | null;
  }[];
  summary: Record<string, WeeklyWorkout>;
  streaks: Record<string, number>;
}

export async function listWeeklyAdherence(): Promise<AthleteWeeklyAdherence[]> {
  const data = await api.get<AdherenceResponse>("/reports/trainer/weekly-adherence");
  return data.athletes.map(athlete => {
    const summary = data.summary[athlete.athlete_id];
    return {
      athleteId: athlete.athlete_id,
      name: fullName(athlete.first_name, athlete.last_name),
      hasActivePlan: !!summary,
      doneThisWeek: summary?.doneThisWeek ?? 0,
      sessionsPerWeek: summary?.sessionsPerWeek ?? 0,
      streakWeeks: data.streaks[athlete.athlete_id] ?? 0,
    };
  });
}

export async function getTrainerCompletionRates(): Promise<TrainerCompletionRatesSummary> {
  const data = await api.get<{
    workout_completion_rate: number;
    nutrition_completion_rate: number;
  }>("/reports/trainer/completion-rates");

  return {
    workoutCompletionRate: data.workout_completion_rate,
    nutritionCompletionRate: data.nutrition_completion_rate,
  };
}

export async function listCompletedPlansForAthlete(
  athleteId: string
): Promise<CompletedPlanEntry[]> {
  const data = await api.get<
    ListResponse<{ id: string; title: string; kind: "workout" | "nutrition"; assigned_at: string }>
  >(`/athletes/${athleteId}/completed-plans`);

  return data.items.map((row) => ({
    id: row.id,
    title: row.title,
    kind: row.kind,
    assignedAt: row.assigned_at,
  }));
}

/**
 * The reports page as an .xlsx (report level full_excel; the server refuses
 * it otherwise with 402 report_locked).
 */
export function downloadReportExcel(): Promise<void> {
  return downloadFile("/reports/trainer/excel", "gymlic-report.xlsx");
}
