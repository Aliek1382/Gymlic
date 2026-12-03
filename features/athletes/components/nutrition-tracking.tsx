"use client";

import { hasQueryError } from "@/lib/api/api-error";
import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate } from "@/lib/iso-date";
import { formatNumber, formatPersianDate } from "@/lib/persian";

const labels = { followed: "طبق برنامه", changed: "با تغییر", skipped: "انجام نشد" } as const;
type Result = keyof typeof labels;
type Meal = { meal_key: string; meal_name: string };
type Log = { meal_key: string; logged_on: string; result: Result; note: string; meal_name?: string | null };
type Tracking = {
  available: true;
  title: string;
  today: string;
  has_previous: boolean;
  historical: boolean;
  plan_id: string;
  plans: { id: string; title: string; started: string; ended: string | null }[];
  dates: string[];
  meals: Meal[];
  logs: Log[];
  reminders: Record<string, string | null>;
};

function MealEntry({ meal, log, reminder, day, path, refresh }: {
  meal: Meal;
  log?: Log;
  reminder?: string | null;
  day: string;
  path: string;
  refresh: () => Promise<void>;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: ({ endpoint, body }: { endpoint: string; body: object }) => api.put(path + endpoint, body),
    onSuccess: refresh,
    onError: error => toast.error(getErrorMessage(error, "ذخیرهٔ وعده انجام نشد.")),
  });

  function logMeal(result: Result | null, message = "") {
    save.mutate({ endpoint: "/log", body: { date: day, result, note: message } });
  }

  return <div className="space-y-2 border-t py-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-medium">{meal.meal_name}</h3>
      <span className="text-xs text-muted-foreground">{log ? labels[log.result] : "بدون ثبت"}</span>
    </div>
    <div className="flex flex-wrap gap-2">
      {(Object.keys(labels) as Result[]).map(result => <Button key={result} size="sm"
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
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">{reminder ? `یادآور روزانه · ${reminder}` : "تنظیم یادآور"}</summary>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label>ساعت تهران
          <Input type="time" dir="ltr" value={time ?? reminder ?? ""} onChange={e => setTime(e.target.value)} />
        </label>
        <Button size="sm" variant="outline" disabled={save.isPending || !(time ?? reminder)}
          onClick={() => save.mutate({ endpoint: "/reminder", body: { time: time ?? reminder } })}>ذخیرهٔ ساعت</Button>
        {reminder && <Button size="sm" variant="ghost" disabled={save.isPending}
          onClick={() => {
            setTime(null);
            save.mutate({ endpoint: "/reminder", body: { time: null } });
          }}>خاموش کردن</Button>}
      </div>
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
  const queryKey = ["nutrition-tracking", viewerId, path, chosenPlan, weeksAgo];
  const cache = useQueryClient();
  const query = useQuery({
    queryKey,
    enabled: !!viewerId,
    queryFn: () => api.get<Tracking | { available: false }>(`${path}?${new URLSearchParams({ weeks_ago: String(weeksAgo), ...(chosenPlan ? { plan_id: chosenPlan } : {}) })}`),
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const data = query.data;
  if (hasQueryError(query)) return <p className="text-sm text-destructive">
    دریافت ثبت وعده‌ها انجام نشد. <button className="underline" onClick={() => void query.refetch()}>تلاش دوباره</button>
  </p>;
  if (query.isPending && (weeksAgo > 0 || chosenPlan)) return <p className="text-sm">در حال دریافت وعده‌ها…</p>;
  if (!data?.available) return null;

  const day = data.dates.includes(selected) ? selected : data.dates.at(-1)!;
  const mealKeys = new Set(data.meals.map(meal => meal.meal_key));
  const logs = data.logs;
  const oldMeals = logs.filter(log => !mealKeys.has(log.meal_key));
  const mealsForDay = [...data.meals, ...oldMeals.filter(log => log.logged_on === day).map(log => ({
    meal_key: log.meal_key, meal_name: log.meal_name || "وعدهٔ قبلی",
  }))];
  const followed = logs.filter(log => log.result === "followed").length;
  const changed = logs.filter(log => log.result === "changed").length;
  const total = data.meals.length * data.dates.length + oldMeals.length;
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
      {!!data.dates.length && (
      <div className="space-y-1 rounded-md bg-muted p-3 text-sm">
        <p>{weeksAgo === 0 && !data.historical ? "این هفته تا امروز" : `هفتهٔ ${formatPersianDate(parseIsoDate(data.dates[0]))}`} · پوشش ثبت {formatNumber(logs.length)} از {formatNumber(total)} وعده</p>
        <p>{formatNumber(followed)} طبق برنامه · {formatNumber(changed)} با تغییر · {formatNumber(logs.length - followed - changed)} انجام نشد · {formatNumber(total - logs.length)} بدون ثبت</p>
        {percent !== null && <p>{formatNumber(percent)}٪ از وعده‌های ثبت‌شده طبق برنامه بود.</p>}
      </div>)}
      <div className="flex flex-wrap gap-2">
        {data.has_previous && <Button size="sm" variant="outline" onClick={() => setWeeksAgo(weeksAgo + 1)}>هفتهٔ قبل</Button>}
        {weeksAgo > 0 && <Button size="sm" variant="outline" onClick={() => setWeeksAgo(weeksAgo - 1)}>هفتهٔ بعد</Button>}
      </div>
      {!!data.dates.length && <label className="flex flex-wrap items-center gap-2 text-sm">روز بررسی
        <select className="rounded-md border bg-background p-2" value={day} onChange={e => setSelected(e.target.value)}>
          {[...data.dates].reverse().map(date => <option key={date} value={date}>
            {date === data.today ? "امروز" : formatPersianDate(parseIsoDate(date))}
          </option>)}
        </select>
      </label>}
      {mealsForDay.map(meal => {
        const log = logs.find(l => l.logged_on === day && l.meal_key === meal.meal_key);
        return planId && weeksAgo === 0 && mealKeys.has(meal.meal_key) ? <MealEntry key={day + meal.meal_key} meal={meal} log={log}
          day={day} reminder={data.reminders[meal.meal_key]} path={`${path}/${meal.meal_key}`}
          refresh={() => cache.invalidateQueries({ queryKey })} />
          : <div key={meal.meal_key} className="border-t pt-2 text-sm">
            <p>{log?.meal_name || meal.meal_name} · {log ? labels[log.result] : "بدون ثبت"}</p>
            {log?.note && <p className="break-words text-muted-foreground">{log.note}</p>}
          </div>;
      })}
    </>}
  </section>;
}
