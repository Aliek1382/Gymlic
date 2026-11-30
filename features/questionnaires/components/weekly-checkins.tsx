"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WEEKDAYS } from "@/features/athletes/utils/workout-plan-text";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate } from "@/lib/iso-date";
import { formatPersianDate, toPersianDigits } from "@/lib/persian";

const pressure = { light: "سبک", balanced: "مناسب", hard: "سنگین" } as const;
type Effort = keyof typeof pressure;
type Answer = { week: string; effort: Effort; note: string };
type Peer = { id: string; name: string; enabled: boolean; answers: Answer[]; send_day: number; send_time: string; notified_this_week: boolean };
type Overview = { available: boolean; week: string; schedule_available?: boolean; items: Peer[] };

function WeeklyRow({ peer, trainer, week, scheduleAvailable, refresh }: {
  peer: Peer; trainer: boolean; week: string; scheduleAvailable: boolean; refresh: () => Promise<void>;
}) {
  const [effort, setEffort] = useState<Effort | null>(null);
  const [note, setNote] = useState("");
  const [sendDay, setSendDay] = useState(peer.send_day);
  const [sendTime, setSendTime] = useState(peer.send_time);
  const [configuring, setConfiguring] = useState(false);
  const current = peer.answers.find(a => a.week === week);
  const base = `/questionnaires/weekly/${peer.id}`;
  const action = useMutation({
    mutationFn: (command: "toggle" | "schedule" | "answer") => trainer
      ? api.put(base + "/settings", command === "schedule"
        ? { enabled: true, send_day: sendDay, send_time: sendTime }
        : { enabled: !peer.enabled })
      : api.post(base + "/answer", { week, effort, note }),
    onSuccess: async () => {
      await refresh();
      setConfiguring(false);
      toast.success(trainer ? "تنظیم چک‌این ذخیره شد." : "پاسخ شما برای مربی ثبت شد.");
    },
    onError: async error => {
      toast.error(getErrorMessage(error, "ذخیره انجام نشد."));
      await refresh();
    },
  });

  return <div className="space-y-3 border-t pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p className="font-medium">{peer.name}</p>
        <p className="text-sm text-muted-foreground">{current ? "این هفته پاسخ داده شد" : peer.enabled ? "در انتظار پاسخ این هفته" : "غیرفعال"}</p>
      </div>
      {trainer && <Button size="sm" variant="outline" disabled={action.isPending}
        onClick={() => {
          if (!peer.enabled && scheduleAvailable) setConfiguring(true);
          else action.mutate("toggle");
        }}>{peer.enabled ? "توقف ارسال هفتگی" : "فعال‌سازی ارسال هفتگی"}</Button>}
      {trainer && peer.enabled && scheduleAvailable && <Button size="sm" variant="ghost" onClick={() => setConfiguring(!configuring)}>
        تغییر زمان اعلان
      </Button>}
    </div>
    {peer.enabled && scheduleAvailable && <p className="text-sm text-muted-foreground">
      اعلان هفتگی · {WEEKDAYS[peer.send_day]}، ساعت {toPersianDigits(peer.send_time)} به وقت تهران
      {peer.notified_this_week && " · اعلان این هفته ارسال شد"}
    </p>}
    {configuring && trainer && <form className="flex flex-wrap items-end gap-2 rounded-md bg-muted/40 p-3" onSubmit={event => {
      event.preventDefault();
      if (sendTime) action.mutate("schedule");
    }}>
      <label className="text-sm">روز ارسال
        <select aria-label="روز ارسال" value={sendDay} className="block rounded-md border bg-background p-2"
          onChange={event => setSendDay(Number(event.target.value))}>
          {WEEKDAYS.map((day, index) => <option key={day} value={index}>{day}</option>)}
        </select>
      </label>
      <label className="text-sm">ساعت تهران
        <Input type="time" dir="ltr" value={sendTime} onChange={event => setSendTime(event.target.value)} />
      </label>
      <Button type="submit" size="sm" disabled={action.isPending || !sendTime}>ذخیرهٔ زمان‌بندی</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => {
        setSendDay(peer.send_day);
        setSendTime(peer.send_time);
        setConfiguring(false);
      }}>انصراف</Button>
      {peer.notified_this_week && <p className="w-full text-xs text-muted-foreground">زمان جدید از اعلان هفتهٔ بعد اعمال می‌شود.</p>}
    </form>}
    {!trainer && peer.enabled && !current && <form className="space-y-3" onSubmit={e => {
      e.preventDefault();
      if (effort) action.mutate("answer");
    }}>
      <fieldset className="flex flex-wrap gap-4" disabled={action.isPending}>
        <legend className="mb-2 text-sm">فشار تمرین این هفته چطور بود؟</legend>
        {(Object.keys(pressure) as Effort[]).map(value => <label key={value} className="flex items-center gap-2">
          <input type="radio" name={peer.id} checked={effort === value} onChange={() => setEffort(value)} />{pressure[value]}
        </label>)}
      </fieldset>
      <label className="block text-sm">برای هفتهٔ بعد چیزی هست که مربی‌ات باید بداند؟ (اختیاری)
        <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={1000}
          className="mt-2 block w-full rounded-md border bg-background p-2" rows={2}/>
      </label>
      <Button size="sm" disabled={!effort || action.isPending}>ارسال به مربی</Button>
    </form>}
    {peer.answers.length > 0 && <details>
      <summary className="cursor-pointer text-sm">پاسخ‌های هفتگی ({peer.answers.length.toLocaleString("fa-IR")})</summary>
      {peer.answers.map(answer => <div key={answer.week} className="mt-2 rounded-md bg-muted p-3 text-sm">
        <p>هفتهٔ {formatPersianDate(parseIsoDate(answer.week))} · فشار تمرین: {pressure[answer.effort]}</p>
        {answer.note && <p className="mt-1 whitespace-pre-wrap break-words">{answer.note}</p>}
      </div>)}
    </details>}
  </div>;
}

export function WeeklyCheckins({ trainer, userId }: { trainer: boolean; userId: string }) {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const queryKey = ["weekly-checkins", userId, trainer];
  const query = useQuery({ queryKey, queryFn: () => api.get<Overview>("/questionnaires/weekly"), staleTime: 0, refetchOnWindowFocus: true });
  if (query.isError) return <p className="text-sm text-destructive">دریافت چک‌این هفتگی انجام نشد. <button onClick={() => void query.refetch()}>تلاش دوباره</button></p>;
  if (!query.data?.available || !query.data.items.length) return null;
  const { week, items, schedule_available } = query.data;
  const filtered = trainer ? items.filter(peer => {
    const answered = peer.answers.some(answer => answer.week === week);
    const matchesStatus = status === "all" || (status === "pending" && peer.enabled && !answered)
      || (status === "answered" && answered) || (status === "inactive" && !peer.enabled);
    return matchesStatus && peer.name.toLocaleLowerCase("fa").includes(search.trim().toLocaleLowerCase("fa"));
  }) : items;
  return <Card className="space-y-3 p-5">
    <h2 className="font-semibold">چک‌این هفتگی</h2>
    <p className="text-sm text-muted-foreground">هفتهٔ {formatPersianDate(parseIsoDate(week))}</p>
    {trainer && schedule_available && <p className="text-sm text-muted-foreground">فرم از شنبه در دسترس شاگرد است. زمان انتخابی برای ارسال اعلان است.</p>}
    {trainer && <div className="flex flex-wrap items-center gap-2">
      <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="جست‌وجوی شاگرد" aria-label="جست‌وجوی شاگرد" className="max-w-52" />
      <select aria-label="وضعیت چک‌این" value={status} onChange={event => setStatus(event.target.value)} className="rounded-md border bg-background p-2 text-sm">
        <option value="all">همهٔ شاگردان</option><option value="pending">در انتظار پاسخ</option>
        <option value="answered">پاسخ‌داده</option><option value="inactive">غیرفعال</option>
      </select>
    </div>}
    {!filtered.length && <p className="text-sm text-muted-foreground">شاگردی با این فیلترها پیدا نشد.</p>}
    {filtered.map(peer => <WeeklyRow key={peer.id + week} peer={peer} week={week} trainer={trainer} scheduleAvailable={!!schedule_available}
      refresh={() => client.invalidateQueries({ queryKey })}/>)}
  </Card>;
}
