"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { JalaliDateField } from "@/components/ui/jalali-date-field";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatPersianDate } from "@/lib/persian";
import { parseIsoDate } from "@/lib/iso-date";
import { addWorkoutDays, WORKOUT_SCHEDULE_LABEL, workoutToday, type WorkoutSchedule } from "../utils/workout-period";

export function WorkoutScheduleFields({
  value,
  onChange,
}: {
  value: WorkoutSchedule | null;
  onChange: (value: WorkoutSchedule) => void;
}) {
  const fieldId = useId();

  if (!value) {
    return (
      <Button type="button" variant="outline" onClick={() => onChange({ mode: "weekly", startsOn: workoutToday(), release: "all" })}>
        افزودن زمان‌بندی
      </Button>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-border p-3">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">بازهٔ برنامه</legend>
        <div className="flex flex-wrap gap-2">
          {(["weekly", "four_week"] as const).map((mode) => (
            <Button
              key={mode}
              type="button"
              size="sm"
              variant={value.mode === mode ? "default" : "outline"}
              aria-pressed={value.mode === mode}
              onClick={() => onChange({ ...value, mode, release: mode === "weekly" ? "all" : value.release })}
            >
              {WORKOUT_SCHEDULE_LABEL[mode]}
            </Button>
          ))}
        </div>
      </fieldset>
      <JalaliDateField id={fieldId} label="تاریخ شروع تمرین" value={value.startsOn}
        onChange={(startsOn) => onChange({ ...value, startsOn })} futureYears={2} />
      {value.mode === "four_week" ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            آخرین روز دوره {formatPersianDate(parseIsoDate(addWorkoutDays(value.startsOn, 27)))} است.
          </p>
          <Label htmlFor={`${fieldId}-release`}>نمایش برای ورزشکار</Label>
          <Select value={value.release} onValueChange={(release: WorkoutSchedule["release"]) => onChange({ ...value, release })}>
            <SelectTrigger id={`${fieldId}-release`} className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همهٔ هفته‌ها پس از ثبت نهایی</SelectItem>
              <SelectItem value="weekly">هر هفته در تاریخ شروع آن</SelectItem>
              <SelectItem value="daily">هر جلسه در روز تمرین آن</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {value.release === "all" ? "برای ثبت نهایی هر چهار هفته را آماده کنید."
              : "با آماده شدن هفتهٔ اول می‌توانید ثبت نهایی کنید. جلسه‌های بعدی را می‌توانید در ادامه بنویسید."}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">جلسه‌های همین الگو از تاریخ شروع هر هفته تکرار می‌شوند.</p>
      )}
    </div>
  );
}
