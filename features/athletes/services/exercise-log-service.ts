import { queryOptions } from "@tanstack/react-query";

import { api, ApiError, getToken } from "@/lib/api/client";
import { enqueue } from "@/lib/offline-queue";
import { isViewAsTab } from "@/lib/view-as";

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

export function exerciseLogsOptions(athleteId?: string) {
  return queryOptions({
    queryKey: ["exercise-logs", athleteId],
    enabled: !!athleteId,
    queryFn: () => api.get<History>(`/athletes/${athleteId}/exercise-logs`),
  });
}

export function exerciseLogKey(planId: string, day: string, slot: string) {
  return JSON.stringify(["exercise-log", planId, day, slot]);
}

/** Store both online and offline edits in the same order for each slot. */
export async function saveExerciseLog(planId: string, input: ExerciseLogInput) {
  const token = getToken();
  if (!token || isViewAsTab()) {
    throw new ApiError("برای ثبت حرکت، با حساب ورزشکار وارد شوید.", 403, "read_only_session");
  }
  const url = `/workout-assignments/${planId}/exercise-log`;
  if (typeof indexedDB === "undefined" && navigator.onLine) {
    await api.put(url, input);
    return { queued: false };
  }
  const stored = await enqueue({
    method: "PUT",
    url,
    body: input,
    token,
    replacementKey: exerciseLogKey(planId, input.performed_on, input.slot_key),
  });
  if (!stored) throw new Error("ذخیرهٔ حرکت روی دستگاه انجام نشد. دوباره تلاش کنید.");
  return { queued: true };
}
