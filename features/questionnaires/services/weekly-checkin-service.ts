import { queryOptions } from "@tanstack/react-query";

import { api } from "@/lib/api/client";
import type { CheckinEffort } from "@/lib/checkin-draft";

type Answer = { week: string; effort: CheckinEffort; note: string };
export type CheckinPeer = { id: string; name: string; enabled: boolean; answers: Answer[]; send_day: number; send_time: string; notified_this_week: boolean };
type Overview = { available: boolean; week: string; schedule_available?: boolean; items: CheckinPeer[] };

export function weeklyCheckinsOptions(userId: string, trainer: boolean) {
  return queryOptions({
    queryKey: ["weekly-checkins", userId, trainer],
    queryFn: () => api.get<Overview>("/questionnaires/weekly"),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}
