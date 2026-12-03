"use client";

import { hasQueryError } from "@/lib/api/api-error";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { toPersianDigits } from "@/lib/persian";
import { WEEKDAYS, type Weekday } from "../utils/workout-plan-text";

type Settings = {
  available: true;
  time: string | null;
  days: Weekday[];
  manual_days: Weekday[];
  automatic: boolean;
};

const path = "/plans/workout/reminder/settings";

export function WorkoutReminder({ userId, planId, compact = false }: { userId: string; planId: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const key = ["workout-reminder", userId, planId];
  const query = useQuery({ queryKey: key, queryFn: () => api.get<Settings | { available: false }>(path) });
  const client = useQueryClient();

  if (hasQueryError(query)) {
    return <p className="text-sm text-destructive">
      دریافت تنظیمات یادآور تمرین انجام نشد.{" "}
      <button className="underline" onClick={() => void query.refetch()}>تلاش دوباره</button>
    </p>;
  }
  if (!query.data?.available) return null;
  const settings = query.data;
  const refresh = () => client.invalidateQueries({ queryKey: key });
  const status = settings.time ? toPersianDigits(settings.time) : "خاموش";

  if (compact) return (
    <div className="mx-auto mb-2 flex max-w-5xl justify-end">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button type="button" variant="outline" className="min-h-11">
            <Bell aria-hidden="true" />
            {settings.time ? "یادآور تمرین" : "تنظیم یادآور تمرین"}
            {settings.time && <bdi dir="ltr" className="text-muted-foreground">{status}</bdi>}
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>یادآور تمرین</DialogTitle>
            <DialogDescription>ساعتی را انتخاب کن که برای دیدن برنامهٔ تمرین مناسب است.</DialogDescription>
          </DialogHeader>
          <ReminderSettings settings={settings} refresh={refresh} onSaved={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );

  return <details className="rounded-xl border bg-background p-3 text-sm">
    <summary className="cursor-pointer font-medium">
      <Bell className="ms-1 inline size-4" aria-hidden="true" /> یادآور تمرین
      <bdi className="mx-2 text-xs text-muted-foreground">{status}</bdi>
    </summary>
    <div className="mt-3"><ReminderSettings settings={settings} refresh={refresh} /></div>
  </details>;
}

function ReminderSettings({ settings, refresh, onSaved }: {
  settings: Settings;
  refresh: () => Promise<void>;
  onSaved?: () => void;
}) {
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
      onSaved?.();
    },
    onError: error => toast.error(getErrorMessage(error, "ذخیرهٔ یادآور انجام نشد.")),
  });

  const canSave = !!time && (settings.automatic || days.length > 0) && !save.isPending;
  return <form className="space-y-3 text-sm" onSubmit={event => {
    event.preventDefault();
    if (canSave) save.mutate(time);
  }}>
      {settings.automatic ? <p className="text-muted-foreground">
        {settings.days.length
          ? `روزهای تمرین این هفته: ${settings.days.join("، ")}`
          : "برای این هفته روز تمرینی در برنامه ثبت نشده است."}
      </p> : <fieldset disabled={save.isPending}>
        <legend className="mb-2">روزهای یادآوری</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map(day => <label key={day} className="flex min-h-10 items-center gap-1 rounded-md border px-2 py-1">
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
        <Button type="submit" className="min-h-11" disabled={!canSave}>ذخیرهٔ یادآور</Button>
        {settings.time && <Button type="button" className="min-h-11" variant="outline" disabled={save.isPending} onClick={() => save.mutate(null)}>
          خاموش کردن
        </Button>}
      </div>
  </form>;
}
