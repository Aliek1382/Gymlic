import { queryOptions } from "@tanstack/react-query";

import { api, putLatest } from "@/lib/api/client";

export type ActualSet = { kg: number; reps: number };

export type ExerciseLog = {
  assignment_id: string;
  performed_on: string;
  slot_key: string;
  exercise_key: string;
  exercise_name: string;
  actual_sets: ActualSet[];
  canonical_key?: string;
  linked_name?: string | null;
};

type History = {
  available: boolean;
  items: ExerciseLog[];
  links_available?: boolean;
  links?: Record<string, { id: string; name: string }>;
};

export type ExerciseLogInput = Pick<ExerciseLog,
  "performed_on" | "slot_key" | "exercise_key" | "exercise_name" | "actual_sets"
> & { done: boolean };

export function listExerciseLogs(athleteId: string) {
  return api.get<History>(`/athletes/${athleteId}/exercise-logs`);
}

export function exerciseLogsOptions(athleteId?: string) {
  return queryOptions({
    queryKey: ["exercise-logs", athleteId],
    enabled: !!athleteId,
    queryFn: () => listExerciseLogs(athleteId!),
  });
}

export function exerciseLogKey(planId: string, day: string, slot: string) {
  return JSON.stringify(["exercise-log", planId, day, slot]);
}

/** Store both online and offline edits in the same order for each slot. */
export function saveExerciseLog(planId: string, input: ExerciseLogInput) {
  return putLatest(
    `/workout-assignments/${planId}/exercise-log`,
    input,
    exerciseLogKey(planId, input.performed_on, input.slot_key)
  );
}
