import { api, fullName } from "@/lib/api/client";
import { readWorkoutSchedule, type WorkoutScheduleRow } from "@/features/athletes/utils/workout-period";
import type { AthleteDashboardData, AthletePlanSummary } from "../types/dashboard-types";

interface PlanRow extends WorkoutScheduleRow {
  id: string;
  title: string;
  description: string | null;
  assigned_at: string;
  builder_mode?: "text" | "structured";
  locked?: boolean;
  invoice?: { id: string; number: string; amount_toman: number };
}

function mapPlan(row: PlanRow | null): AthletePlanSummary | null {
  if (!row) return null;

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    assignedAt: row.assigned_at,
    builderMode: row.builder_mode ?? "text",
    workoutSchedule: readWorkoutSchedule(row),
    invoice:
      row.locked && row.invoice
        ? { id: row.invoice.id, number: row.invoice.number, amountToman: row.invoice.amount_toman }
        : null,
  };
}

/** The athlete's own current plans — the API resolves them from the session. */
export async function getAthleteDashboard(): Promise<AthleteDashboardData> {
  const data = await api.get<{
    todays_workout: PlanRow | null;
    nutrition_plan: PlanRow | null;
    suspended_trainers?: { id: string; first_name: string | null; last_name: string | null }[];
  }>("/dashboard/athlete");

  return {
    todaysWorkout: mapPlan(data.todays_workout),
    nutritionPlan: mapPlan(data.nutrition_plan),
    suspendedTrainers: (data.suspended_trainers ?? []).map((t) => fullName(t.first_name, t.last_name, "مربی")),
  };
}
