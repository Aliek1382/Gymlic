"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate } from "@/lib/iso-date";
import { formatPersianDate } from "@/lib/persian";

const pressure = { light: "سبک", balanced: "مناسب", hard: "سنگین" } as const;
type Effort = keyof typeof pressure;
type Answer = { week: string; effort: Effort; note: string };
type Peer = { id: string; name: string; enabled: boolean; answers: Answer[] };
type Overview = { available: boolean; week: string; items: Peer[] };

function WeeklyRow({ peer, trainer, week, refresh }: {
  peer: Peer; trainer: boolean; week: string; refresh: () => Promise<void>;
}) {
  const [effort, setEffort] = useState<Effort | null>(null);
  const [note, setNote] = useState("");
  const current = peer.answers.find(a => a.week === week);
  const base = `/questionnaires/weekly/${peer.id}`;
  const action = useMutation({
    mutationFn: () => trainer
      ? api.put(base + "/settings", { enabled: !peer.enabled })
      : api.post(base + "/answer", { week, effort, note }),
    onSuccess: async () => {
      await refresh();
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
        onClick={() => action.mutate()}>{peer.enabled ? "توقف ارسال هفتگی" : "فعال‌سازی ارسال هفتگی"}</Button>}
    </div>
    {!trainer && peer.enabled && !current && <form className="space-y-3" onSubmit={e => {
      e.preventDefault();
      if (effort) action.mutate();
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
  const queryKey = ["weekly-checkins", userId, trainer];
  const query = useQuery({ queryKey, queryFn: () => api.get<Overview>("/questionnaires/weekly"), staleTime: 0, refetchOnWindowFocus: true });
  if (query.isError) return <p className="text-sm text-destructive">دریافت چک‌این هفتگی انجام نشد. <button onClick={() => void query.refetch()}>تلاش دوباره</button></p>;
  if (!query.data?.available || !query.data.items.length) return null;
  const { week, items } = query.data;
  return <Card className="space-y-3 p-5">
    <h2 className="font-semibold">چک‌این هفتگی</h2>
    <p className="text-sm text-muted-foreground">هفتهٔ {formatPersianDate(parseIsoDate(week))}</p>
    {items.map(peer => <WeeklyRow key={peer.id + week} peer={peer} week={week} trainer={trainer}
      refresh={() => client.invalidateQueries({ queryKey })}/>)}
  </Card>;
}
