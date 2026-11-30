"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api/client";
import { parseIsoDate, todayIso } from "@/lib/iso-date";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useProfile } from "@/features/authentication";

type ActualSet = { kg: number; reps: number };
type Log = { assignment_id: string; performed_on: string; slot_key: string; exercise_key: string; exercise_name: string; actual_sets: ActualSet[] };
type History = { available: boolean; items: Log[] };

function useLogs(id?: string) {
  return useQuery({ queryKey: ["exercise-logs", id], enabled: !!id,
    queryFn: () => api.get<History>(`/athletes/${id}/exercise-logs`) });
}

function describe(sets: ActualSet[]) {
  return sets.map(s => `${s.kg.toLocaleString("fa-IR")} کیلو × ${s.reps.toLocaleString("fa-IR")}`).join("، ");
}

function records(log: Log, logs: Log[]) {
  const older = logs.filter(l => l.exercise_key === log.exercise_key && l.performed_on < log.performed_on);
  return log.actual_sets.filter((s, i, sets) => {
    const previous = older.flatMap(l => l.actual_sets).filter(p => p.reps === s.reps);
    return previous.length > 0 && previous.every(p => p.kg < s.kg)
      && sets.every((p, j) => p.reps !== s.reps || p.kg < s.kg || (p.kg === s.kg && j >= i));
  });
}

export function ExerciseHistory({ athleteId }: { athleteId: string }) {
  const logs = useLogs(athleteId);
  const [count, setCount] = useState(10);
  if (logs.isError) return <p>دریافت سابقهٔ حرکات ناموفق بود.</p>;
  if (!logs.data?.available) return null;
  const items = logs.data.items;
  return <section className="space-y-3 rounded-xl border p-4">
    <h2 className="font-semibold">سابقهٔ اجرای حرکات</h2>
    {!items.length && <p className="text-sm text-muted-foreground">هنوز حرکتی ثبت نشده است.</p>}
    {items.slice(0, count).map(l => {
      const pr = records(l, items);
      return <div key={JSON.stringify([l.performed_on,l.assignment_id,l.slot_key])} className="border-t pt-2 text-sm">
        <b>{l.exercise_name}</b> · {parseIsoDate(l.performed_on).toLocaleDateString("fa-IR")}
        <p>{describe(l.actual_sets) || "انجام شد"}</p>
        {!!pr.length && <p className="text-primary">رکورد شخصی: {describe(pr)}</p>}
      </div>;
    })}
    {items.length > count && <Button variant="outline" onClick={() => setCount(count + 10)}>نمایش بیشتر</Button>}
  </section>;
}

export function ExerciseTracking({ planId, slot, exerciseKey, name }: {
  planId: string; slot: string; exerciseKey: string; name: string;
}) {
  const user = useProfile();
  const logs = useLogs(user.data?.id);
  const cache = useQueryClient();
  const [draft, setDraft] = useState<{kg: string; reps: string}[] | null>(null);
  const [busy, setBusy] = useState(false);
  const day = todayIso();
  if (!logs.data?.available) return null;
  const items = logs.data.items;
  const current = items.find(l => l.assignment_id === planId && l.performed_on === day && l.slot_key === slot);
  const previous = items.find(l => l.exercise_key === exerciseKey && l.performed_on < day && l.actual_sets.length);
  const pr = current ? records(current, items) : [];

  async function save(done: boolean, sets: ActualSet[]) {
    setBusy(true);
    try {
      await api.put(`/workout-assignments/${planId}/exercise-log`, {
        done, actual_sets: sets, slot_key: slot, exercise_key: exerciseKey, exercise_name: name, performed_on: day,
      });
      await cache.invalidateQueries({ queryKey: ["exercise-logs", user.data?.id] });
      void cache.invalidateQueries({ queryKey: ["progress", "goals", user.data?.id] });
      setDraft(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ثبت حرکت انجام نشد.");
    } finally { setBusy(false); }
  }

  function submit() {
    if (!draft) return;
    const sets = draft.map(s => ({ kg: Number(s.kg), reps: Number(s.reps) }));
    if (draft.some(s => !s.kg.trim() || !s.reps.trim()) ||
        sets.some(s => !Number.isFinite(s.kg) || s.kg < 0 || s.kg > 2000 || !Number.isInteger(s.reps) || s.reps < 1 || s.reps > 1000)) {
      toast.error("وزنه و تعداد تکرار هر ست را کامل کنید.");
      return;
    }
    void save(true, sets);
  }

  return <div className="mb-2 space-y-2 rounded-lg bg-muted/40 p-2 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant={current ? "secondary" : "outline"} aria-label={`انجام حرکت ${name}`} aria-pressed={!!current} disabled={busy}
        onClick={() => {
          if (current?.actual_sets.length && !window.confirm("تیک حرکت و ست‌های ثبت‌شدهٔ امروز حذف شوند؟")) return;
          void save(!current, []);
        }}>{current ? "✓ انجام شد" : "انجام دادم"}</Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDraft(
        current?.actual_sets.length ? current.actual_sets.map(s => ({kg:String(s.kg), reps:String(s.reps)})) : [{kg:"", reps:""}]
      )}>{current?.actual_sets.length ? "ویرایش ست‌ها" : "ثبت ست"}</Button>
      <span>{name}</span>
    </div>
    {!!current?.actual_sets.length && <p>امروز: {describe(current.actual_sets)}</p>}
    {!!pr.length && <p className="text-primary">رکورد شخصی: {describe(pr)}</p>}
    {previous && <div className="flex flex-wrap items-center gap-2">
      <span>جلسهٔ قبل: {describe(previous.actual_sets)}</span>
      {!current?.actual_sets.length && !draft && <Button disabled={busy} size="sm" variant="outline"
        onClick={() => void save(true, previous.actual_sets)}>مثل جلسهٔ قبل</Button>}
    </div>}
    {draft && <fieldset disabled={busy} className="space-y-2">
      {draft.map((s,i) => <div key={i} className="flex items-center gap-2">
        <span>ست {(i+1).toLocaleString("fa-IR")}</span>
        {(["kg","reps"] as const).map(k => <label key={k}>{k === "kg" ? "کیلوگرم" : "تکرار"}
          <Input type="number" min={k === "kg" ? 0 : 1} step={k === "kg" ? "0.01" : "1"} value={s[k]}
            onChange={e => setDraft(draft.map((v,j) => j === i ? {...v,[k]:e.target.value} : v))}/>
        </label>)}
        <Button variant="ghost" size="sm" onClick={() => setDraft(draft.filter((_,j) => j !== i))}>حذف ست</Button>
      </div>)}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" disabled={draft.length >= 100} onClick={() => setDraft([...draft, {...(draft.at(-1) ?? {kg:"",reps:""})}])}>افزودن ست</Button>
        <Button size="sm" onClick={submit}>ذخیره</Button>
        <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>انصراف</Button>
      </div>
    </fieldset>}
  </div>;
}
