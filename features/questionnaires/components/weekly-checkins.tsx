"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WEEKDAYS } from "@/features/athletes/utils/workout-plan-text";
import { Card } from "@/components/ui/card";
import { api, getToken } from "@/lib/api/client";
import { hasQueryError } from "@/lib/api/api-error";
import { checkinDraftKey, readCheckinDraft, writeCheckinDraft, type CheckinDraft, type CheckinEffort } from "@/lib/checkin-draft";
import { useBrowserOnline } from "@/lib/use-browser-online";
import { isViewAsTab } from "@/lib/view-as";
import { weeklyCheckinsOptions, type CheckinPeer } from "../services/weekly-checkin-service";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate } from "@/lib/iso-date";
import { formatPersianDate, toPersianDigits } from "@/lib/persian";

const pressure = { light: "سبک", balanced: "مناسب", hard: "سنگین" } as const;
function WeeklyRow({ peer, trainer, userId, week, scheduleAvailable, refresh }: {
  peer: CheckinPeer; trainer: boolean; userId: string; week: string; scheduleAvailable: boolean; refresh: () => Promise<void>;
}) {
  const online = useBrowserOnline();
  const [ownerToken] = useState(getToken);
  const localDraft = !trainer && !!ownerToken && !isViewAsTab();
  const key = checkinDraftKey(userId, peer.id);
  const [draft, setDraft] = useState(() => localDraft ? readCheckinDraft(key) : null);
  const [storageFailed, setStorageFailed] = useState(false);
  const previousDraft = draft && draft.week !== week && !peer.answers.some(answer => answer.week === draft.week) ? draft : null;
  const effort = draft?.week === week ? draft.effort : null;
  const note = draft?.week === week ? draft.note : "";

  function changeDraft(next: CheckinDraft | null) {
    setDraft(next);
    if (localDraft && getToken() === ownerToken) setStorageFailed(!writeCheckinDraft(key, next));
  }

  const [sendDay, setSendDay] = useState(peer.send_day);
  const [sendTime, setSendTime] = useState(peer.send_time);
  const [configuring, setConfiguring] = useState(false);
  const current = peer.answers.find(a => a.week === week);
  const base = `/questionnaires/weekly/${peer.id}`;
  // Covers a successful send from another tab, or a response lost after the
  // server committed. Keep a draft for a different week until the user acts.
  useEffect(() => {
    if (!localDraft || getToken() !== ownerToken) return;
    const saved = readCheckinDraft(key);
    if (saved && peer.answers.some(answer => answer.week === saved.week)) writeCheckinDraft(key, null);
  }, [key, localDraft, ownerToken, peer.answers]);

  const action = useMutation({
    mutationFn: (command: "toggle" | "schedule" | "answer") => trainer
      ? api.put(base + "/settings", command === "schedule"
        ? { enabled: true, send_day: sendDay, send_time: sendTime }
        : { enabled: !peer.enabled })
      : api.post(base + "/answer", { week, effort, note }),
    onSuccess: async () => {
      if (!trainer && localDraft && getToken() === ownerToken) {
        const saved = readCheckinDraft(key);
        if (saved?.week === week && saved.effort === effort && saved.note === note) writeCheckinDraft(key, null);
        setDraft(null);
      }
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
      if (effort && navigator.onLine && !action.isPending) action.mutate("answer");
    }}>
      {previousDraft && <div className="space-y-2 rounded-md bg-muted p-3 text-sm">
        <p>پیش‌نویس هفتهٔ {formatPersianDate(parseIsoDate(previousDraft.week))} روی این دستگاه مانده است.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline"
            onClick={() => changeDraft({ ...previousDraft, week })}>استفاده برای این هفته</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => changeDraft(null)}>حذف پیش‌نویس قبلی</Button>
        </div>
      </div>}
      <fieldset className="space-y-3" disabled={action.isPending || !!previousDraft || isViewAsTab()}>
        <legend className="mb-2 text-sm">فشار تمرین این هفته چطور بود؟</legend>
        <div className="flex flex-wrap gap-4">
          {(Object.keys(pressure) as CheckinEffort[]).map(value => <label key={value} className="flex items-center gap-2">
            <input type="radio" name={peer.id} checked={effort === value}
              onChange={() => changeDraft({ week, effort: value, note })} />{pressure[value]}
          </label>)}
        </div>
        <label className="block text-sm">برای هفتهٔ بعد چیزی هست که مربی‌ات باید بداند؟ (اختیاری)
          <textarea value={note} onChange={event => changeDraft({ week, effort, note: event.target.value })} maxLength={1000}
            className="mt-2 block w-full rounded-md border bg-background p-2" rows={2}/>
        </label>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={!online || !effort || action.isPending || isViewAsTab()}>ارسال به مربی</Button>
        {!previousDraft && draft && <Button type="button" size="sm" variant="ghost" disabled={action.isPending}
          onClick={() => changeDraft(null)}>پاک کردن پیش‌نویس</Button>}
      </div>
      {storageFailed ? <p role="status" className="text-sm text-destructive">ذخیرهٔ پیش‌نویس روی این دستگاه انجام نشد.</p>
        : draft && <p role="status" className="text-sm text-muted-foreground">پیش‌نویس روی این دستگاه ذخیره شد.</p>}
      {!online && <p className="text-sm text-muted-foreground">بعد از اتصال، «ارسال به مربی» را بزنید.</p>}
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
  const options = weeklyCheckinsOptions(userId, trainer);
  const query = useQuery(options);
  if (hasQueryError(query)) return <p className="text-sm text-destructive">دریافت چک‌این هفتگی انجام نشد. <button onClick={() => void query.refetch()}>تلاش دوباره</button></p>;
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
    {filtered.map(peer => <WeeklyRow key={userId + peer.id + week} peer={peer} userId={userId} week={week} trainer={trainer} scheduleAvailable={!!schedule_available}
      refresh={() => client.invalidateQueries({ queryKey: options.queryKey })}/>)}
  </Card>;
}
