"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { WEEKDAYS, type Weekday } from "../utils/workout-plan-text";

type Settings = {
  available: true;
  time: string | null;
  days: Weekday[];
  manual_days: Weekday[];
  automatic: boolean;
};

const path = "/plans/workout/reminder/settings";

export function WorkoutReminder({ userId, planId }: { userId: string; planId: string }) {
  const key = ["workout-reminder", userId, planId];
  const query = useQuery({ queryKey: key, queryFn: () => api.get<Settings | { available: false }>(path) });
  const client = useQueryClient();

  if (query.isError) {
    return <p className="text-sm text-destructive">
      دریافت تنظیمات یادآور تمرین انجام نشد.{" "}
      <button className="underline" onClick={() => void query.refetch()}>تلاش دوباره</button>
    </p>;
  }
  if (!query.data?.available) return null;
  return <ReminderSettings settings={query.data} refresh={() => client.invalidateQueries({ queryKey: key })} />;
}

function ReminderSettings({ settings, refresh }: { settings: Settings; refresh: () => Promise<void> }) {
  const [draftTime, setDraftTime] = useState<string | null>(null);
  const [draftDays, setDraftDays] = useState<Weekday[] | null>(null);
  const time = draftTime ?? settings.time ?? "";
  const days = draftDays ?? settings.manual_days;
  const save = useMutation({
    mutationFn: (nextTime: string | null) => api.put(path, { time: nextTime, manual_days: days }),
    onSuccess: async (_, savedTime) => {
      await refresh();
      setDraftTime(null);
      setDraftDays(null);
      toast.success(savedTime ? "یادآور تمرین ذخیره شد." : "یادآور تمرین خاموش شد.");
    },
    onError: error => toast.error(getErrorMessage(error, "ذخیرهٔ یادآور انجام نشد.")),
  });

  return <details className="rounded-xl border bg-background p-3 text-sm">
    <summary className="cursor-pointer font-medium">
      <Bell className="ms-1 inline size-4" aria-hidden="true" /> یادآور تمرین
      <span className="ms-2 text-xs text-muted-foreground">{settings.time ?? "خاموش"}</span>
    </summary>
    <div className="mt-3 space-y-3">
      {settings.automatic ? <p className="text-muted-foreground">
        {settings.days.length
          ? `روزهای تمرین این هفته: ${settings.days.join("، ")}`
          : "برای این هفته روز تمرینی در برنامه ثبت نشده است."}
      </p> : <fieldset disabled={save.isPending}>
        <legend className="mb-2">روزهای یادآوری</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map(day => <label key={day} className="flex items-center gap-1 rounded-md border px-2 py-1">
            <input type="checkbox" checked={days.includes(day)} onChange={event => {
              setDraftDays(event.target.checked ? [...days, day] : days.filter(value => value !== day));
            }}/>
            {day}
          </label>)}
        </div>
      </fieldset>}
      <div className="flex flex-wrap items-end gap-2">
        <label>ساعت تهران
          <Input type="time" dir="ltr" value={time} disabled={save.isPending} onChange={event => setDraftTime(event.target.value)} />
        </label>
        <Button size="sm" disabled={!time || (!settings.automatic && !days.length) || save.isPending}
          onClick={() => save.mutate(time)}>ذخیرهٔ یادآور</Button>
        {settings.time && <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate(null)}>
          خاموش کردن
        </Button>}
      </div>
    </div>
  </details>;
}
