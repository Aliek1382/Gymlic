"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useFeatureCheck } from "@/features/site-settings";
import { ApiError, getToken } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate } from "@/lib/iso-date";
import { formatNumber, formatPersianDate } from "@/lib/persian";
import { useBrowserOnline } from "@/lib/use-browser-online";
import { isViewAsTab } from "@/lib/view-as";
import { listAthletes } from "../services/athlete-service";
import {
  COACH_OFFLINE_LIMIT, editCoachCopies, getCoachCopy, readCoachCopies, unexpiredCoachCopies,
  type CoachOfflineCopy,
} from "../services/coach-offline-service";

const stamp = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran",
});

function subscribeSession(listener: () => void) {
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

function lostAccess(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

function CopyDetails({ copy, nutrition, progress }: {
  copy: CoachOfflineCopy; nutrition: boolean; progress: boolean;
}) {
  const plans = [{ label: "تمرین", plan: copy.workout }, ...(nutrition ? [{ label: "تغذیه", plan: copy.nutrition }] : [])];
  return <div className="space-y-3">
    {plans.map(({ label, plan }) => <section key={label} className="rounded-lg border p-3">
      <h3 className="mb-1 font-semibold">{label}{plan && ` · ${plan.title}`}</h3>
      {!plan && <p className="text-sm text-muted-foreground">برنامهٔ فعالی ثبت نشده است.</p>}
      {plan?.description && <p className="whitespace-pre-wrap break-words text-sm">{plan.description}</p>}
      {plan?.sections.map((section, index) => <div key={index} className="mt-2 text-sm">
        <p className="font-medium">{section.title}</p>
        <ul className="list-inside list-disc">{section.lines.map((line, lineIndex) => <li key={lineIndex}>{line}</li>)}</ul>
      </div>)}
    </section>)}
    {progress && <section className="space-y-2 rounded-lg border p-3 text-sm">
      <h3 className="font-semibold">سوابق اخیر</h3>
      {!copy.measurements.length && !copy.exercises.length && <p className="text-muted-foreground">سابقه‌ای ثبت نشده است.</p>}
      {copy.measurements.map((entry, index) => <p key={index}>
        {formatPersianDate(parseIsoDate(entry.date.slice(0, 10)))} · {[
          entry.weight != null && `وزن ${formatNumber(entry.weight)} کیلوگرم`,
          entry.bodyFat != null && `چربی ${formatNumber(entry.bodyFat)}٪`,
          entry.waist != null && `دور کمر ${formatNumber(entry.waist)} سانتی‌متر`,
        ].filter(Boolean).join(" · ") || "اندازه‌گیری"}
      </p>)}
      {copy.exercises.map((entry, index) => <p key={index}>
        {formatPersianDate(parseIsoDate(entry.date))} · {entry.name}
        {entry.sets.length > 0 && ` · ${entry.sets.map(set => `${formatNumber(set.kg)} کیلو × ${formatNumber(set.reps)}`).join("، ")}`}
      </p>)}
    </section>}
  </div>;
}

export function CoachOfflinePanel({ coachId }: { coachId: string }) {
  const online = useBrowserOnline();
  const [ownerToken] = useState(getToken);
  const currentToken = useSyncExternalStore(subscribeSession, getToken, () => null);
  const allowed = !!currentToken && currentToken === ownerToken && !isViewAsTab();
  const isEnabled = useFeatureCheck();
  const nutrition = isEnabled("nutrition");
  const progress = isEnabled("progress");
  const client = useQueryClient();
  const [selected, setSelected] = useState("");
  const refreshStamp = useRef(0);
  const copies = useQuery({
    queryKey: ["coach-offline-copies", coachId],
    queryFn: readCoachCopies,
    enabled: allowed,
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
    networkMode: "always",
    meta: { persist: false },
  });
  const roster = useQuery({
    queryKey: ["coach-offline-roster", coachId],
    queryFn: listAthletes,
    enabled: online && allowed,
    staleTime: 0,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
    meta: { persist: false },
  });

  const rosterRevision = client.getQueryState(["coach-offline-roster", coachId])?.dataUpdateCount ?? 0;

  useEffect(() => {
    if (!online || !allowed || !copies.data) return;
    const token = getToken();
    const queryKey = ["coach-offline-copies", coachId];
    if (lostAccess(roster.error)) {
      if (copies.data.length) {
        void editCoachCopies(() => []).then(() => client.invalidateQueries({ queryKey })).catch(() => undefined);
      }
      return;
    }
    if (!roster.data || roster.isFetching || !roster.isFetchedAfterMount || roster.error ||
        refreshStamp.current === rosterRevision) return;
    refreshStamp.current = rosterRevision;
    const byId = new Map(roster.data.map(athlete => [athlete.id, athlete]));
    const refresh = async () => {
      const known = copies.data;
      if (!known?.length) return;
      const replacements = new Map<string, CoachOfflineCopy | null>();
      const revisions = new Map(known.map(copy => [copy.id, copy.revision]));
      await Promise.all(known.map(async copy => {
        const athlete = byId.get(copy.id);
        if (!athlete) { replacements.set(copy.id, null); return; }
        try {
          replacements.set(copy.id, await getCoachCopy(athlete, { nutrition, progress }));
        } catch (error) {
          if (lostAccess(error)) replacements.set(copy.id, null);
        }
      }));
      if (getToken() !== token || refreshStamp.current !== rosterRevision || !replacements.size) return;
      await editCoachCopies(current => current.flatMap(copy => {
        if (!replacements.has(copy.id)) return [copy];
        const latest = replacements.get(copy.id);
        if (!latest) return [];
        return revisions.get(copy.id) === copy.revision ? [latest] : [copy];
      }));
      await client.invalidateQueries({ queryKey });
    };
    void refresh().catch(() => undefined);
  }, [allowed, online, coachId, client, copies.data, roster.data, roster.error, rosterRevision, roster.isFetchedAfterMount, roster.isFetching, nutrition, progress]);

  const save = useMutation({
    mutationFn: async (id: string) => {
      const token = getToken();
      const athlete = roster.data?.find(row => row.id === id);
      if (!athlete || !navigator.onLine || !allowed) throw new Error("برای دریافت نسخهٔ آفلاین به اینترنت وصل شوید.");
      const copy = await getCoachCopy(athlete, { nutrition, progress });
      if (getToken() !== token) throw new Error("نشست تغییر کرده است.");
      const rosterState = client.getQueryState<Awaited<ReturnType<typeof listAthletes>>>(["coach-offline-roster", coachId]);
      if (lostAccess(rosterState?.error) || !rosterState?.data?.some(row => row.id === id)) {
        throw new Error("دسترسی به این شاگرد تغییر کرده است.");
      }
      let full = false;
      await editCoachCopies(current => {
        const others = current.filter(row => row.id !== id);
        full = others.length >= COACH_OFFLINE_LIMIT;
        return full ? current : [...others, copy];
      });
      if (full) throw new Error("ظرفیت نسخه‌های آفلاین پر است. ابتدا یک نسخه را حذف کنید.");
    },
    onSuccess: async () => {
      setSelected("");
      await client.invalidateQueries({ queryKey: ["coach-offline-copies", coachId] });
      toast.success("نسخهٔ آفلاین ذخیره شد.");
    },
    onError: error => toast.error(getErrorMessage(error, "ذخیرهٔ نسخه انجام نشد.")),
  });
  const remove = useMutation({
    mutationFn: (id: string) => editCoachCopies(current => current.filter(copy => copy.id !== id)),
    onSuccess: () => client.invalidateQueries({ queryKey: ["coach-offline-copies", coachId] }),
    onError: error => toast.error(getErrorMessage(error, "حذف نسخه انجام نشد.")),
  });

  if (!allowed) return <p className="text-sm text-muted-foreground">ذخیرهٔ آفلاین از حساب اصلی مربی در دسترس است.</p>;
  const saved = lostAccess(roster.error) ? [] : unexpiredCoachCopies(copies.data);
  const choices = roster.data?.filter(athlete => !saved.some(copy => copy.id === athlete.id)) ?? [];

  return <div className="space-y-4">
    <Card className="space-y-2 p-4">
      <p className="text-sm text-muted-foreground">برنامهٔ فعال و آخرین سوابق حداکثر {formatNumber(COACH_OFFLINE_LIMIT)} شاگرد را روی این دستگاه برای {formatNumber(48)} ساعت ذخیره کنید.</p>
      {online && !lostAccess(roster.error) && <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">انتخاب شاگرد
          <select className="min-h-9 rounded-md border bg-background px-2" value={selected}
            onChange={event => setSelected(event.target.value)} disabled={save.isPending}>
            <option value="">انتخاب کنید</option>
            {choices.map(athlete => <option key={athlete.id} value={athlete.id}>{athlete.name}</option>)}
          </select>
        </label>
        <Button size="sm" disabled={!selected || save.isPending || saved.length >= COACH_OFFLINE_LIMIT}
          onClick={() => save.mutate(selected)}>ذخیرهٔ آفلاین</Button>
        {saved.length > 0 && <Button size="sm" variant="outline" disabled={roster.isFetching}
          onClick={() => void roster.refetch()}>بررسی به‌روزرسانی</Button>}
      </div>}
      {!online && <p className="text-sm text-muted-foreground">برای افزودن شاگرد یا دریافت اطلاعات تازه، به اینترنت وصل شوید.</p>}
      {roster.isError && online && <p role="status" className="text-sm text-muted-foreground">فهرست آنلاین شاگردان در دسترس نیست.</p>}
    </Card>
    {copies.isLoading ? <p role="status" className="text-sm">در حال خواندن نسخه‌های ذخیره‌شده…</p>
      : copies.isError ? <p role="status" className="text-sm">دسترسی به نسخه‌های آفلاین ممکن نشد.</p>
      : !saved.length && <p className="text-sm text-muted-foreground">نسخه‌ای برای نمایش روی این دستگاه وجود ندارد.</p>}
    {saved.map(copy => <Card key={copy.id} className="space-y-2 p-4">
      <details>
        <summary className="cursor-pointer font-semibold">{copy.name}</summary>
        <p className="my-2 text-xs text-muted-foreground">آخرین همگام‌سازی {stamp.format(copy.savedAt)}</p>
        <CopyDetails copy={copy} nutrition={nutrition} progress={progress} />
      </details>
      <Button size="sm" variant="ghost" disabled={remove.isPending}
        onClick={() => remove.mutate(copy.id)}>حذف نسخه از این دستگاه</Button>
    </Card>)}
  </div>;
}
