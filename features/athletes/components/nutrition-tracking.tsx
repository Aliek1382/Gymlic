"use client";

import { hasQueryError } from "@/lib/api/api-error";
import { useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, getToken } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate } from "@/lib/iso-date";
import { formatNumber, formatPersianDate } from "@/lib/persian";
import { getPendingMutations, subscribePendingCount, type QueuedMutation } from "@/lib/offline-queue";
import { flushQueue, notifyIfQueued } from "@/lib/offline-sync";
import { useBrowserOnline } from "@/lib/use-browser-online";
import { useWorkoutToday } from "../hooks/use-workout-today";
import { addWorkoutDays } from "../utils/workout-period";
import { getPersianWeekStart, toDateKey } from "../utils/workout-plan-weekday";
import {
  mealPath, nutritionTrackingOptions, saveMealLog,
  type Meal, type MealChange, type MealLog, type MealResult,
} from "../services/nutrition-tracking-service";

const labels = { followed: "طبق برنامه", changed: "با تغییر", skipped: "انجام نشد" } as const;
const emptyQueue: readonly QueuedMutation[] = [];

function MealEntry({ meal, log, reminder, day, path, refresh, pending, online }: {
  meal: Meal;
  log?: MealLog;
  pending: boolean;
  online: boolean;
  reminder?: string | null;
  day: string;
  path: string;
  refresh: () => Promise<void>;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const reminderAction = useMutation({
    mutationFn: (remindAt: string | null) => api.put(path + "/reminder", { time: remindAt }),
    onSuccess: refresh,
    onError: error => toast.error(getErrorMessage(error, "ذخیرهٔ یادآور انجام نشد.")),
  });
  const save = useMutation({
    mutationFn: (body: MealChange) => saveMealLog(path, body),
    onSuccess: async result => {
      if (!result.queued) return refresh();
      if (!navigator.onLine) { notifyIfQueued(result); return; }
      // Release the form once the edit is locally durable.
      void flushQueue().then(delivered => { if (delivered > 0) void refresh(); });
    },
    onError: error => toast.error(getErrorMessage(error, "ذخیرهٔ وعده انجام نشد.")),
  });

  function logMeal(result: MealResult | null, message = "") {
    save.mutate({ date: day, result, note: message.trim() });
  }

  return <div className="space-y-2 border-t py-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-medium">{meal.meal_name}</h3>
      <span className="text-xs text-muted-foreground">{log ? labels[log.result] : "بدون ثبت"}</span>
    </div>
    <div className="flex flex-wrap gap-2">
      {(Object.keys(labels) as MealResult[]).map(result => <Button key={result} size="sm"
        variant={log?.result === result ? "secondary" : "outline"} aria-pressed={log?.result === result}
        disabled={save.isPending} onClick={() => {
          setNote(result === "changed" ? log?.note ?? "" : null);
          logMeal(result, result === "changed" ? log?.note : undefined);
        }}>{labels[result]}</Button>)}
      {log && <Button variant="ghost" size="sm" disabled={save.isPending}
        onClick={() => { setNote(null); logMeal(null); }}>پاک کردن ثبت</Button>}
    </div>
    {note !== null ? <div className="flex flex-wrap items-end gap-2">
      <label className="w-full text-sm sm:flex-1">چه چیزی تغییر کرد؟ (اختیاری)
        <Input maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
      </label>
      <Button variant="outline" size="sm" disabled={save.isPending}
        onClick={() => logMeal("changed", note)}>ذخیرهٔ یادداشت</Button>
    </div> : log?.note && <p className="text-sm">{log.note}</p>}
    {pending && <p role="status" className="text-xs text-muted-foreground">تغییر این وعده در انتظار ارسال است.</p>}
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">{reminder ? `یادآور روزانه · ${reminder}` : "تنظیم یادآور"}</summary>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label>ساعت تهران
          <Input type="time" dir="ltr" value={time ?? reminder ?? ""} onChange={e => setTime(e.target.value)} />
        </label>
        <Button size="sm" variant="outline" disabled={!online || reminderAction.isPending || !(time ?? reminder)}
          onClick={() => reminderAction.mutate(time ?? reminder ?? null)}>ذخیرهٔ ساعت</Button>
        {reminder && <Button size="sm" variant="ghost" disabled={!online || reminderAction.isPending}
          onClick={() => {
            setTime(null);
            reminderAction.mutate(null);
          }}>خاموش کردن</Button>}
      </div>
      {!online && <p className="mt-2 text-muted-foreground">تغییر یادآور به اینترنت نیاز دارد.</p>}
    </details>
  </div>;
}

export function NutritionTracking({ planId, athleteId, viewerId }: {
  planId?: string;
  athleteId?: string;
  viewerId?: string;
}) {
  const [chosenPlan, setChosenPlan] = useState("");
  const [selected, setSelected] = useState("");
  const [weeksAgo, setWeeksAgo] = useState(0);
  const path = planId ? `/plans/nutrition/${planId}/tracking` : `/athletes/${athleteId}/nutrition-tracking`;
  const options = nutritionTrackingOptions(path, viewerId, chosenPlan, weeksAgo);
  const cache = useQueryClient();
  const online = useBrowserOnline();
  const todayTehran = useWorkoutToday(!!planId);
  const queue = useSyncExternalStore(subscribePendingCount, getPendingMutations, () => emptyQueue);
  const query = useQuery(options);
  const data = query.data;
  if (hasQueryError(query)) return <p className="text-sm text-destructive">
    دریافت ثبت وعده‌ها انجام نشد. <button className="underline" onClick={() => void query.refetch()}>تلاش دوباره</button>
  </p>;
  if (query.isPending && (weeksAgo > 0 || chosenPlan)) return <p className="text-sm">در حال دریافت وعده‌ها…</p>;
  if (!data?.available) return null;

  const editable = !!planId && weeksAgo === 0;
  let today = data.today;
  let dates = data.dates;
  if (editable && todayTehran > data.today && dates.length) {
    today = todayTehran;
    const weekStart = toDateKey(getPersianWeekStart(parseIsoDate(today)));
    const first = weekStart > dates[0] ? weekStart : dates[0];
    dates = Array.from({ length: 7 }, (_, index) => addWorkoutDays(first, index)).filter(date => date <= today);
  }
  const day = dates.includes(selected) ? selected : dates.at(-1)!;
  const mealKeys = new Set(data.meals.map(meal => meal.meal_key));
  const pending = new Map<string, MealChange>();
  let logs = data.logs;
  if (editable) {
    const token = getToken();
    const urls = new Map(data.meals.map(meal => [mealPath(path, meal.meal_key) + "/log", meal]));
    const overlaid = new Map(logs.filter(log => dates.includes(log.logged_on))
      .map(log => [JSON.stringify([log.logged_on, log.meal_key]), log]));
    for (const record of queue) {
      const meal = urls.get(record.url);
      if (!meal || !token || record.token !== token || !record.replacementKey) continue;
      const change = record.body as MealChange;
      if (!dates.includes(change.date)) continue;
      const key = JSON.stringify([change.date, meal.meal_key]);
      pending.set(key, change);
      if (change.result === null) overlaid.delete(key);
      else overlaid.set(key, {
        meal_key: meal.meal_key, meal_name: meal.meal_name, logged_on: change.date, result: change.result, note: change.note,
      });
    }
    logs = [...overlaid.values()];
  }
  const oldMeals = logs.filter(log => !mealKeys.has(log.meal_key));
  const mealsForDay = [...data.meals, ...oldMeals.filter(log => log.logged_on === day).map(log => ({
    meal_key: log.meal_key, meal_name: log.meal_name || "وعدهٔ قبلی",
  }))];
  const followed = logs.filter(log => log.result === "followed").length;
  const changed = logs.filter(log => log.result === "changed").length;
  const total = data.meals.length * dates.length + oldMeals.length;
  const percent = logs.length ? Math.round(followed / logs.length * 100) : null;
  return <section className="space-y-3 rounded-xl border bg-background p-4">
    <h2 className="font-semibold">{planId ? "ثبت وعده‌ها و پایبندی غذایی" : "سابقه و پایبندی تغذیه"}</h2>
    {!planId && <label className="flex flex-wrap items-center gap-2 text-sm">برنامهٔ غذایی
      <select aria-label="برنامهٔ غذایی" className="max-w-full rounded-md border bg-background p-2" value={chosenPlan || data.plan_id}
        onChange={event => {
          setChosenPlan(event.target.value);
          setSelected("");
          setWeeksAgo(0);
        }}>
        {data.plans?.map(plan => <option key={plan.id} value={plan.id}>
          {plan.title} · {formatPersianDate(parseIsoDate(plan.started))}{plan.ended ? "" : " · فعال"}
        </option>)}
      </select>
    </label>}
    {query.isPlaceholderData ? <p role="status" className="text-sm text-muted-foreground">در حال دریافت وعده‌ها…</p> : <>
      {!planId && data.historical && <p className="text-sm text-muted-foreground">سوابق برنامهٔ پایان‌یافته</p>}
      {!data.meals.length && !logs.length && <p className="text-sm text-muted-foreground">در این بازه وعده‌ای برای نمایش وجود ندارد.</p>}
      {!!dates.length && (
      <div className="space-y-1 rounded-md bg-muted p-3 text-sm">
        <p>{weeksAgo === 0 && !data.historical ? "این هفته تا امروز" : `هفتهٔ ${formatPersianDate(parseIsoDate(dates[0]))}`} · پوشش ثبت {formatNumber(logs.length)} از {formatNumber(total)} وعده</p>
        <p>{formatNumber(followed)} طبق برنامه · {formatNumber(changed)} با تغییر · {formatNumber(logs.length - followed - changed)} انجام نشد · {formatNumber(total - logs.length)} بدون ثبت</p>
        {percent !== null && <p>{formatNumber(percent)}٪ از وعده‌های ثبت‌شده طبق برنامه بود.</p>}
        {pending.size > 0 && <p className="text-muted-foreground">این خلاصه شامل تغییرهای در انتظار ارسال است.</p>}
      </div>)}
      <div className="flex flex-wrap gap-2">
        {data.has_previous && <Button size="sm" variant="outline" onClick={() => setWeeksAgo(weeksAgo + 1)}>هفتهٔ قبل</Button>}
        {weeksAgo > 0 && <Button size="sm" variant="outline" onClick={() => setWeeksAgo(weeksAgo - 1)}>هفتهٔ بعد</Button>}
      </div>
      {!!dates.length && <label className="flex flex-wrap items-center gap-2 text-sm">روز بررسی
        <select className="rounded-md border bg-background p-2" value={day} onChange={e => setSelected(e.target.value)}>
          {[...dates].reverse().map(date => <option key={date} value={date}>
            {date === today ? "امروز" : formatPersianDate(parseIsoDate(date))}
          </option>)}
        </select>
      </label>}
      {!!dates.length && mealsForDay.map(meal => {
        const log = logs.find(l => l.logged_on === day && l.meal_key === meal.meal_key);
        return editable && mealKeys.has(meal.meal_key) ? <MealEntry key={day + meal.meal_key} meal={meal} log={log}
          day={day} reminder={data.reminders[meal.meal_key]} path={mealPath(path, meal.meal_key)}
          pending={pending.has(JSON.stringify([day, meal.meal_key]))} online={online}
          refresh={() => cache.invalidateQueries({ queryKey: ["nutrition-tracking", viewerId] })} />
          : <div key={meal.meal_key} className="border-t pt-2 text-sm">
            <p>{log?.meal_name || meal.meal_name} · {log ? labels[log.result] : "بدون ثبت"}</p>
            {log?.note && <p className="break-words text-muted-foreground">{log.note}</p>}
          </div>;
      })}
    </>}
  </section>;
}
