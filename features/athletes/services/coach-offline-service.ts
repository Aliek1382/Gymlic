import { formatNumber } from "@/lib/persian";
import { getToken } from "@/lib/api/client";
import { changeSessionOfflineValue, readSessionOfflineValue } from "@/lib/query-persist";
import { listMeasurements } from "@/features/progress/services/progress-service";
import { listPlans } from "./athlete-service";
import { listExerciseLogs, type ActualSet } from "./exercise-log-service";
import { listNutritionPlanMeals } from "./nutrition-plan-builder-service";
import { listWorkoutPlanDays } from "./workout-plan-builder-service";
import { currentWorkoutPlanId, workoutToday } from "../utils/workout-period";

const STORE_KEY = "coach-offline-v1";
export const COACH_OFFLINE_LIMIT = 5;
export const COACH_OFFLINE_MAX_AGE = 48 * 60 * 60 * 1000;

type PlanCopy = { title: string; description: string | null; sections: { title: string; lines: string[] }[] };
export type CoachOfflineCopy = {
  id: string;
  name: string;
  savedAt: number;
  revision: string;
  workout: PlanCopy | null;
  nutrition: PlanCopy | null;
  measurements: { date: string; weight: number | null; bodyFat: number | null; waist: number | null }[];
  exercises: { date: string; name: string; sets: ActualSet[] }[];
};

export type CoachOfflineFeatures = { nutrition: boolean; progress: boolean };

export function unexpiredCoachCopies(copies: CoachOfflineCopy[] = []) {
  return copies.filter(copy => Date.now() - copy.savedAt < COACH_OFFLINE_MAX_AGE);
}

export async function readCoachCopies() {
  const copies = await readSessionOfflineValue<CoachOfflineCopy[]>(STORE_KEY) ?? [];
  const valid = unexpiredCoachCopies(copies);
  if (valid.length !== copies.length) {
    await changeSessionOfflineValue<CoachOfflineCopy[]>(STORE_KEY, unexpiredCoachCopies);
  }
  return valid;
}

export async function editCoachCopies(change: (copies: CoachOfflineCopy[]) => CoachOfflineCopy[]) {
  const stored = await changeSessionOfflineValue<CoachOfflineCopy[]>(STORE_KEY, value => change(unexpiredCoachCopies(value)));
  if (!stored) throw new Error("ذخیرهٔ آفلاین روی این دستگاه ممکن نشد.");
}

export async function getCoachCopy(athlete: { id: string; name: string }, features: CoachOfflineFeatures): Promise<CoachOfflineCopy> {
  const token = getToken();
  const target = { athleteId: athlete.id };
  const [workouts, nutritionPlans, measurements, logs] = await Promise.all([
    listPlans("workout", target),
    features.nutrition ? listPlans("nutrition", target) : null,
    features.progress ? listMeasurements(athlete.id) : [],
    features.progress ? listExerciseLogs(athlete.id) : null,
  ]);
  if (getToken() !== token) throw new Error("نشست تغییر کرده است.");
  const workoutId = currentWorkoutPlanId(workouts.items, workoutToday());
  const workout = workouts.items.find(plan => plan.id === workoutId);
  const nutrition = nutritionPlans?.items.find(plan => plan.status === "active");
  const [days, meals] = await Promise.all([
    workout?.builderMode === "structured" ? listWorkoutPlanDays(workout.id) : [],
    nutrition?.builderMode === "structured" ? listNutritionPlanMeals(nutrition.id) : [],
  ]);

  return {
    id: athlete.id,
    name: athlete.name,
    savedAt: Date.now(),
    revision: crypto.randomUUID(),
    workout: workout ? {
      title: workout.title,
      description: workout.description,
      sections: days.map(day => ({
        title: day.dayName ?? `هفتهٔ ${formatNumber(day.weekNumber)} · روز ${formatNumber(day.dayNumber)}`,
        lines: day.exercises.map(move => [
          move.exerciseName, move.sets != null ? `${formatNumber(move.sets)} ست` : null,
          move.reps ? `${move.reps} تکرار` : null,
          move.weightKg != null ? `${formatNumber(move.weightKg)} کیلوگرم` : null,
          move.restSeconds != null ? `${formatNumber(move.restSeconds)} ثانیه استراحت` : null,
          move.techniqueName,
          move.techniqueDescription,
          move.note,
        ].filter(Boolean).join(" · ")),
      })),
    } : null,
    nutrition: nutrition ? {
      title: nutrition.title,
      description: nutrition.description,
      sections: meals.map(meal => ({
        title: meal.mealName,
        lines: meal.items.map(food => [
          food.foodName, `${formatNumber(food.amount)} ${food.unit ?? food.defaultUnit}`, food.note,
        ].filter(Boolean).join(" · ")),
      })),
    } : null,
    measurements: [...measurements].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)).slice(0, 5)
      .map(row => ({ date: row.recordedAt, weight: row.weightKg, bodyFat: row.bodyFatPercent, waist: row.waistCm })),
    exercises: (logs?.items ?? []).slice(0, 10)
      .map(row => ({ date: row.performed_on, name: row.exercise_name, sets: row.actual_sets })),
  };
}
