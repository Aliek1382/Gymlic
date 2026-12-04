"use client";

import { downloadCsv } from "@/lib/download-csv";
import { useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { JalaliDateField } from "@/components/ui/jalali-date-field";
import { addWorkoutDays } from "@/features/athletes/utils/workout-period";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useAuthContext } from "@/features/authentication/hooks/use-auth-context";
import { useWorkoutToday } from "@/features/athletes/hooks/use-workout-today";
import { hasQueryError, isNetworkError } from "@/lib/api/api-error";
import { api, getToken, type ListResponse } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate } from "@/lib/iso-date";
import { getPendingMutations, subscribePendingCount, type QueuedMutation } from "@/lib/offline-queue";
import { flushQueue, notifyIfQueued } from "@/lib/offline-sync";
import { formatNumber, formatPersianDate, toPersianDigits } from "@/lib/persian";
import { useBrowserOnline } from "@/lib/use-browser-online";
import { isViewAsTab } from "@/lib/view-as";
import {
  attendancePath, classMemberName, saveAttendance, todayClassesOptions,
  type AttendanceChange, type ClassMember, type ClubClass, type Participant,
} from "./class-service";

const emptyQueue: readonly QueuedMutation[] = [];

function CreateClass({ clubId, date, bookingReady, close, refresh }: {
  clubId: string; date: string; bookingReady: boolean; close: () => void; refresh: () => Promise<void>;
}) {
  const online = useBrowserOnline();
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [search, setSearch] = useState("");
  const [booking, setBooking] = useState(false);
  const [capacity, setCapacity] = useState("12");
  const [selected, setSelected] = useState<string[]>([]);
  const roster = useQuery({
    queryKey: ["club-class-member-options", clubId, date],
    queryFn: () => api.get<ListResponse<ClassMember>>(`/clubs/${clubId}/class-member-options?date=${date}`),
    enabled: online,
    meta: { persist: false },
  });
  const create = useMutation({
    mutationFn: () => api.post(`/clubs/${clubId}/classes`, { title: title.trim(), starts_at: time, date, members: selected, capacity: booking ? Number(capacity) : null }),
    onSuccess: async () => {
      await refresh();
      close();
      toast.success("کلاس ثبت شد.");
    },
    onError: error => toast.error(getErrorMessage(error, "ساخت کلاس انجام نشد.")),
  });

  const canSubmit = online && !!title.trim() && !!time && !create.isPending &&
    (booking ? Number.isInteger(Number(capacity)) && Number(capacity) >= Math.max(1, selected.length) && Number(capacity) <= 100 : selected.length > 0);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSubmit) create.mutate();
  }

  return <Card className="p-4">
    <form className="space-y-4" onSubmit={submit}>
      <h2 className="font-semibold">کلاس جدید</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">نام کلاس
          <Input required maxLength={100} value={title} onChange={event => setTitle(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">ساعت شروع به وقت تهران
          <Input required type="time" dir="ltr" value={time} onChange={event => setTime(event.target.value)} />
        </label>
      </div>
      {bookingReady && <div className="space-y-2">
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={booking} disabled={create.isPending}
          onChange={event => setBooking(event.target.checked)} /> رزرو از پنل اعضا</label>
        {booking && <label className="grid max-w-48 gap-1 text-sm">ظرفیت کل کلاس
          <Input required type="number" min={Math.max(1, selected.length)} max={100} value={capacity}
            onChange={event => setCapacity(event.target.value)} />
        </label>}
      </div>}
      <fieldset className="space-y-2" disabled={!online || create.isPending}>
        <legend className="mb-1 text-sm">اعضای کلاس · {formatNumber(selected.length)} انتخاب‌شده</legend>
        <Input aria-label="جست‌وجوی عضو کلاس" placeholder="نام عضو را جست‌وجو کنید" value={search}
          onChange={event => setSearch(event.target.value)} />
        {roster.isLoading && <p className="text-sm text-muted-foreground">در حال دریافت اعضای فعال…</p>}
        {roster.isError && <p className="text-sm text-destructive">دریافت اعضا انجام نشد.</p>}
        {roster.data?.items.length === 0 && <p className="text-sm text-muted-foreground">عضو فعالی برای افزودن وجود ندارد.</p>}
        <div className="max-h-52 space-y-1 overflow-y-auto">
          {roster.data?.items.filter(member => classMemberName(member).includes(search.trim())).map(member =>
            <label key={member.id} className="flex items-center gap-2 p-1 text-sm">
              <input type="checkbox" checked={selected.includes(member.id)}
                disabled={selected.length >= 100 && !selected.includes(member.id)}
                onChange={event => setSelected(current => event.target.checked
                  ? [...current, member.id]
                  : current.filter(id => id !== member.id))} />
              {classMemberName(member)}
            </label>
          )}
        </div>
      </fieldset>
      {!online && <p className="text-sm">برای ساخت کلاس به اینترنت وصل شوید.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!canSubmit}>ساخت کلاس</Button>
        <Button type="button" variant="ghost" disabled={create.isPending} onClick={close}>انصراف</Button>
      </div>
    </form>
  </Card>;
}

function AttendanceRow({ clubId, sessionId, date, member, pending, refresh }: {
  clubId: string; sessionId: string; date: string; member: Participant;
  pending?: AttendanceChange; refresh: () => Promise<void>;
}) {
  const path = attendancePath(clubId, sessionId, member.id);
  const recorded = pending ? pending.attended : member.attended;
  const save = useMutation({
    mutationFn: (attended: boolean | null) => saveAttendance(path, { date, attended }),
    onSuccess: async result => {
      if (!result.queued) return refresh();
      if (!navigator.onLine) { notifyIfQueued(result); return; }
      void flushQueue().then(count => { if (count > 0) void refresh(); });
    },
    onError: error => toast.error(getErrorMessage(error, "ذخیرهٔ حضور انجام نشد.")),
  });

  return <li className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm">
    <div>
      <p>{classMemberName(member)}</p>
      {pending && <p role="status" className="text-xs text-muted-foreground">در انتظار ارسال</p>}
    </div>
    <div className="flex flex-wrap gap-1">
      {([[true, "حاضر"], [false, "غایب"]] as const).map(([value, label]) =>
        <Button key={label} size="sm" variant={recorded === value ? "default" : "outline"}
          aria-pressed={recorded === value} disabled={save.isPending} onClick={() => save.mutate(value)}>{label}</Button>)}
      {recorded !== null && <Button variant="ghost" size="sm" disabled={save.isPending}
        onClick={() => save.mutate(null)}>پاک کردن ثبت</Button>}
    </div>
  </li>;
}

function ClassCard({ clubId, date, today, item, queue, refresh }: {
  clubId: string; date: string; today: string; item: ClubClass; queue: readonly QueuedMutation[]; refresh: () => Promise<void>;
}) {
  const online = useBrowserOnline();
  const [confirm, setConfirm] = useState(false);
  const token = getToken();
  const changes = new Map(queue.filter(change => token && change.token === token && change.method === "PUT")
    .map(change => [change.url, change.body as AttendanceChange]));
  const rows = item.members.map(member => ({ member, pending: changes.get(attendancePath(clubId, item.id, member.id)) }));
  const present = rows.filter(({ member, pending }) => (pending ? pending.attended : member.attended) === true).length;
  const editable = date <= today && date >= addWorkoutDays(today, -6);
  const started = rows.some(({ member, pending }) => member.attended !== null || pending);
  return <Card className="space-y-2 p-4">
    <details>
      <summary className="cursor-pointer font-semibold">
        {item.title} · ساعت {toPersianDigits(item.starts_at)}
        {date <= today && ` · ${formatNumber(present)} از ${formatNumber(rows.length)} حاضر`}
        {item.capacity && ` · ${formatNumber(rows.length)} از ${formatNumber(item.capacity)} نفر`}
      </summary>
      <ul className="mt-3">
        {rows.map(({ member, pending }) => editable
          ? <AttendanceRow key={member.id} {...{ clubId, date, member, pending, refresh }} sessionId={item.id} />
          : <li key={member.id} className="flex justify-between gap-2 border-t py-2 text-sm">
            {classMemberName(member)}
            {date < today && <span>{member.attended === null ? "ثبت نشده" : member.attended ? "حاضر" : "غایب"}</span>}
          </li>)}
      </ul>
      {online && date >= today && !started && <Button variant="ghost" size="sm" onClick={() => setConfirm(true)}>لغو کلاس</Button>}
    </details>
    <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="لغو کلاس"
      description="کلاس لغو می‌شود و اعضایی که ثبت‌نام کرده‌اند وضعیت لغو را می‌بینند." confirmLabel="لغو کلاس"
      errorMessage="لغو کلاس انجام نشد."
      onConfirm={async () => {
        await api.post(`/clubs/${clubId}/classes/${item.id}/cancel`);
        await refresh();
      }} />
  </Card>;
}

export function ClubClassesPage() {
  const { data: auth } = useAuthContext();
  const membership = auth?.activeMembership;
  const online = useBrowserOnline();
  const today = useWorkoutToday();
  const params = useSearchParams();
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const date = online ? (pickedDate ?? today) : today;
  const [creating, setCreating] = useState(params.get("new") === "1");
  const earliest = addWorkoutDays(today, -30);
  const latest = addWorkoutDays(today, 60);
  function pickDate(next: string) {
    if (next < earliest || next > latest) {
      toast.error("تاریخ را از ۳۰ روز قبل تا ۶۰ روز آینده انتخاب کنید.");
      return;
    }
    setPickedDate(next === today ? null : next);
    setCreating(false);
  }
  const client = useQueryClient();
  const queue = useSyncExternalStore(subscribePendingCount, getPendingMutations, () => emptyQueue);
  const canManage = !isViewAsTab() && !!membership && (membership.role === "owner" || membership.role === "reception");
  const clubId = membership?.clubId ?? "";
  const options = todayClassesOptions(clubId, date);
  const query = useQuery({ ...options, enabled: canManage && (online || date === today) });
  const refresh = () => client.invalidateQueries({ queryKey: ["club-classes", clubId] });
  const current = query.data?.date === date ? query.data : undefined;

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold">کلاس‌های باشگاه</h1>
        <p className="text-sm text-muted-foreground">{formatPersianDate(parseIsoDate(date))}</p>
      </div>
      {online && canManage && date >= today && !creating && <Button onClick={() => setCreating(true)}>کلاس جدید</Button>}
    </div>
    {!canManage ? <p className="text-sm">این بخش برای مالک و پذیرش باشگاه در دسترس است.</p> : <>
      {online && <div className="flex flex-wrap items-end gap-2">
        <JalaliDateField id="class-date" label="تاریخ کلاس‌ها" value={date}
          onChange={pickDate} pastYears={2} futureYears={1} />
        <div className="flex flex-wrap gap-1">
          <Button type="button" size="sm" variant="outline" disabled={date <= earliest}
            onClick={() => pickDate(addWorkoutDays(date, -1))}>روز قبل</Button>
          <Button type="button" size="sm" variant="outline" disabled={date >= latest}
            onClick={() => pickDate(addWorkoutDays(date, 1))}>روز بعد</Button>
          {date !== today && <Button type="button" size="sm" variant="ghost" onClick={() => pickDate(today)}>امروز</Button>}
        </div>
      </div>}
      {online && creating && date >= today && <CreateClass key={date} {...{ clubId, date, refresh }}
        bookingReady={!!current?.booking_ready} close={() => setCreating(false)} />}
      {query.isLoading && <p className="text-sm text-muted-foreground">در حال دریافت کلاس‌ها…</p>}
      {!online && !current ? <p role="status" className="text-sm text-muted-foreground">
        فهرست امروز روی این دستگاه ذخیره نشده است. ابتدا یک بار آنلاین بازش کنید.
      </p> : hasQueryError(query) ? <p role="status" className="text-sm text-muted-foreground">
        {isNetworkError(query.error) ? "فهرست امروز روی این دستگاه ذخیره نشده است. ابتدا یک بار آنلاین بازش کنید."
          : getErrorMessage(query.error, "دریافت کلاس‌ها انجام نشد.")}
      </p> : current && <>
        {!online && <p className="text-sm text-muted-foreground">فهرست ذخیره‌شدهٔ امروز · ثبت‌های معوق پس از اتصال ارسال می‌شوند.</p>}
        {current.items.length === 0 && <p className="text-sm text-muted-foreground">برای این تاریخ کلاسی ثبت نشده است.</p>}
        {online && date <= today && current.items.some(item => item.members.length) && <Button type="button" variant="outline"
          onClick={() => downloadCsv(`gymlic-attendance-${date}.csv`, [
            ["تاریخ میلادی", "کلاس", "ساعت تهران", "عضو", "وضعیت حضور"],
            ...current.items.flatMap(item => item.members.map(member =>
              [date, item.title, item.starts_at, classMemberName(member),
                member.attended === null ? "ثبت نشده" : member.attended ? "حاضر" : "غایب"])),
          ])}>خروجی حضور همان روز</Button>}
        {current.items.map(item => <ClassCard key={item.id} {...{ clubId, date, today, item, queue, refresh }} />)}
      </>}
    </>}
  </div>;
}
