"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { JalaliDateField } from "@/components/ui/jalali-date-field";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate } from "@/lib/iso-date";
import { formatNumber, formatPersianDate, toAsciiDigits } from "@/lib/persian";

const metrics = {
  weight: { label: "وزن بدن", unit: "کیلوگرم" },
  waist: { label: "دور کمر", unit: "سانتی‌متر" },
  chest: { label: "دور سینه", unit: "سانتی‌متر" },
  performance: { label: "عملکرد تمرینی", unit: "کیلوگرم" },
} as const;

type Metric = keyof typeof metrics;
type Exercise = { key: string; name: string };
type Goal = {
  id: string;
  metric: Metric;
  exercise_name: string | null;
  reps: number | null;
  target: number;
  baseline: number | null;
  current: number | null;
  percent: number | null;
  remaining: number | null;
  due_on: string | null;
};
type Overview = { available: true; today: string; exercises: Exercise[]; items: Goal[] };
const progressGoalsKey = (athleteId: string) => ["progress", "goals", athleteId] as const;

export function useProgressGoals(athleteId: string) {
  return useQuery({
    queryKey: progressGoalsKey(athleteId),
    queryFn: () => api.get<Overview | { available: false }>(`/progress/goals/${athleteId}`),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

function title(goal: Goal) {
  return goal.exercise_name ? `${goal.exercise_name} · ${formatNumber(goal.reps ?? 0)} تکرار` : metrics[goal.metric].label;
}

function amount(value: number | null, unit: string) {
  return value === null ? "—" : `${value.toLocaleString("fa-IR", { maximumFractionDigits: 2 })} ${unit}`;
}

function GoalForm({ goal, exercises, today, path, done }: {
  goal: Goal | null;
  exercises: Exercise[];
  today: string;
  path: string;
  done: () => Promise<void>;
}) {
  const [metric, setMetric] = useState<Metric>(goal?.metric ?? "weight");
  const [exercise, setExercise] = useState("");
  const [reps, setReps] = useState("");
  const [target, setTarget] = useState(goal ? String(goal.target) : "");
  const [due, setDue] = useState(goal?.due_on ?? "");
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: (body: { metric: Metric; target: number; due_on: string | null; exercise_key?: string; reps?: number }) =>
      goal ? api.patch(`${path}/${goal.id}`, body) : api.post(path, body),
    onSuccess: done,
    onError: err => setError(getErrorMessage(err, "ذخیرهٔ هدف انجام نشد.")),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(toAsciiDigits(target).replace("٫", "."));
    const repetitions = Number(toAsciiDigits(reps));
    if (!Number.isFinite(value) || value <= 0 || value > (metric === "performance" ? 2000 : 999.9)) {
      setError("مقدار هدف را به‌صورت عدد معتبر وارد کنید.");
      return;
    }
    const performance = metric === "performance" && !goal;
    if (performance && (!exercise || !Number.isInteger(repetitions) || repetitions < 1 || repetitions > 1000)) {
      setError("حرکت و تعداد تکرار معتبر انتخاب کنید.");
      return;
    }
    if (due && due < today && due !== goal?.due_on) {
      setError("مهلت را از امروز به بعد انتخاب کنید.");
      return;
    }
    setError("");
    save.mutate({ metric, target: value, due_on: due || null,
      ...(performance ? { exercise_key: exercise, reps: repetitions } : {}) });
  }

  return <form className="space-y-4" onSubmit={submit}>
    {goal ? <p className="text-sm font-medium">{title(goal)}</p> : <label className="block text-sm">
      شاخص هدف
      <select className="mt-1 block w-full rounded-md border bg-background p-2" value={metric}
        onChange={event => setMetric(event.target.value as Metric)}>
        {(Object.keys(metrics) as Metric[]).map(key => <option key={key} value={key}>{metrics[key].label}</option>)}
      </select>
    </label>}
    {!goal && metric === "performance" && (exercises.length ? <div className="space-y-3">
      <label className="block text-sm">حرکت
        <select className="mt-1 block w-full rounded-md border bg-background p-2" value={exercise}
          onChange={event => setExercise(event.target.value)}>
          <option value="">انتخاب حرکت از سابقهٔ ست‌ها</option>
          {exercises.map(item => <option key={item.key} value={item.key}>{item.name}</option>)}
        </select>
      </label>
      <label className="block text-sm">تعداد تکرار در یک ست
        <Input className="mt-1" inputMode="numeric" value={reps} onChange={event => setReps(event.target.value)} />
      </label>
    </div> : <p className="text-sm text-muted-foreground">برای انتخاب حرکت، ابتدا وزنه و تکرار یک ست را در برنامهٔ تمرینی ثبت کنید.</p>)}
    <label className="block text-sm">مقدار هدف ({metrics[metric].unit})
      <Input className="mt-1" inputMode="decimal" value={target} onChange={event => setTarget(event.target.value)} />
    </label>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={!!due} onChange={event => setDue(event.target.checked ? today : "")} />
      تعیین مهلت (اختیاری)
    </label>
    {due && <JalaliDateField id="progress-goal-deadline" label="مهلت هدف" value={due} onChange={setDue}
      pastYears={1} futureYears={3} />}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button type="submit" disabled={save.isPending || (!goal && metric === "performance" && !exercises.length)}>ذخیرهٔ هدف</Button>
  </form>;
}

export function ProgressGoals({ athleteId }: { athleteId: string }) {
  const path = `/progress/goals/${athleteId}`;
  const queryKey = progressGoalsKey(athleteId);
  const cache = useQueryClient();
  const [editing, setEditing] = useState<Goal | "new" | null>(null);
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const goals = useProgressGoals(athleteId);
  const remove = useMutation({
    mutationFn: (goal: Goal) => api.delete(`${path}/${goal.id}`),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey });
      setDeleting(null);
      toast.success("هدف حذف شد.");
    },
  });

  if (goals.isError) return <p className="text-sm text-destructive">
    دریافت هدف‌ها انجام نشد.{" "}<button className="underline" onClick={() => void goals.refetch()}>تلاش دوباره</button>
  </p>;
  const data = goals.data;
  if (!data?.available) return null;

  return <Card className="space-y-3 p-4">
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-semibold">هدف‌های پیشرفت</h2>
      <Button variant="outline" size="sm" onClick={() => setEditing("new")}>هدف جدید</Button>
    </div>
    {!data.items.length && <p className="text-sm text-muted-foreground">هنوز هدفی ثبت نشده است.</p>}
    <div className="grid gap-3 md:grid-cols-2">
      {data.items.map(goal => {
        const { unit } = metrics[goal.metric];
        return <article key={goal.id} className="space-y-3 rounded-lg border p-3">
          <div className="flex flex-wrap justify-between gap-2">
            <h3 className="text-sm font-medium">{title(goal)}</h3>
            {goal.percent === 100 && <span className="text-sm font-medium text-primary">هدف محقق شد</span>}
          </div>
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <div><dt className="text-muted-foreground">شروع</dt><dd>{amount(goal.baseline, unit)}</dd></div>
            <div><dt className="text-muted-foreground">{goal.metric === "performance" ? "بهترین ست از زمان هدف" : "آخرین ثبت"}</dt><dd>{amount(goal.current, unit)}</dd></div>
            <div><dt className="text-muted-foreground">هدف</dt><dd>{amount(goal.target, unit)}</dd></div>
          </dl>
          {goal.percent === null ? <p className="text-sm text-muted-foreground">
            {goal.metric === "performance" ? "منتظر ثبت ست با همین تعداد تکرار" : "منتظر اندازه‌گیری تازه"}
          </p> : <div className="space-y-1">
            <Progress value={goal.percent} aria-label={`پیشرفت ${title(goal)}`} />
            <p className="text-sm">{formatNumber(goal.percent)}٪ مسیر طی شده
              {goal.remaining !== null && goal.remaining > 0 && ` · ${amount(goal.remaining, unit)} تا هدف`}
            </p>
          </div>}
          {goal.due_on && <p className="text-sm text-muted-foreground">
            مهلت {formatPersianDate(parseIsoDate(goal.due_on))}
            {goal.due_on < data.today && goal.percent !== 100 && " · مهلت گذشته"}
          </p>}
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(goal)}>ویرایش</Button>
            <Button size="sm" variant="ghost" onClick={() => setDeleting(goal)}>حذف هدف</Button>
          </div>
        </article>;
      })}
    </div>
    <Dialog open={editing !== null} onOpenChange={open => { if (!open) setEditing(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing === "new" ? "هدف جدید" : "ویرایش هدف"}</DialogTitle>
          <DialogDescription>ورزشکار و مربی مرتبط این هدف و پیشرفت آن را می‌بینند.</DialogDescription>
        </DialogHeader>
        {editing && <GoalForm goal={editing === "new" ? null : editing} exercises={data.exercises} today={data.today} path={path}
          done={async () => {
            await cache.invalidateQueries({ queryKey });
            setEditing(null);
            toast.success("هدف ذخیره شد.");
          }} />}
      </DialogContent>
    </Dialog>
    <ConfirmDialog open={deleting !== null} onOpenChange={open => { if (!open) setDeleting(null); }}
      title="حذف هدف" description={deleting ? `هدف «${title(deleting)}» حذف شود؟` : ""}
      confirmLabel="حذف هدف" errorMessage="هدف حذف نشد." onConfirm={async () => { if (deleting) await remove.mutateAsync(deleting); }} />
  </Card>;
}
