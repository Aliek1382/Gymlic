"use client";

import { useId, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { JalaliDateField } from "@/components/ui/jalali-date-field";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { api, query } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate, todayIso } from "@/lib/iso-date";
import { formatNumber, formatPersianDate } from "@/lib/persian";
import { WEEKDAYS } from "@/features/athletes/utils/workout-plan-text";
import type { AdminPermission } from "@/features/authentication/services/auth-context-service";

export const ATHLETE_RECORD_PERMISSIONS = ["athletes.progress", "athletes.training", "athletes.nutrition",
  "athletes.followups"] as const satisfies readonly AdminPermission[];

type Scope = "athletes" | "clubs";
type SetValue = { kg: number | string; reps: number | string };
type Value = string | number | boolean | string[] | SetValue[] | null;
type Field = {
  label: string;
  type: "text" | "textarea" | "number" | "choice" | "date" | "time" | "bool" | "weekdays" | "sets" | "exercise";
  nullable: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  precision?: number;
  options?: { label: string; value: string }[];
};
type Item = {
  key: Record<string, string>;
  title: string;
  detail: string | null;
  values: Record<string, Value>;
  readonly: string[];
  version: string;
};
type Page = { available: boolean; fields: Record<string, Field>; items: Item[]; has_more: boolean };
type Section = { key: string; label: string };
const PRIVATE_QUERY = { meta: { persist: false }, gcTime: 0, staleTime: 0 } as const;

export function AdminRecordsDialog({ scope, id, name, onClose }: {
  scope: Scope;
  id: string;
  name: string;
  onClose: () => void;
}) {
  const base = `/admin/records/${scope}/${id}`;
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["admin-records", scope, id],
    queryFn: () => api.get<{ sections: Section[] }>(base),
    ...PRIVATE_QUERY,
  });
  const [picked, setPicked] = useState("");
  const sections = data?.sections ?? [];
  const resource = sections.find((section) => section.key === picked) ?? sections[0];
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{scope === "clubs" ? "عضویت ورزشکاران" : "داده‌های ورزشکار"} · {name}</DialogTitle>
          <DialogDescription>رکورد موردنظر را باز و مقدار درست را ذخیره کنید. اصلاحات در لاگ فعالیت ثبت می‌شوند.</DialogDescription>
        </DialogHeader>
        {isPending && <p role="status" className="text-sm text-muted-foreground">در حال بارگذاری…</p>}
        {isError && <p className="text-sm text-destructive">دریافت بخش‌های مدیریت ممکن نشد. <Button type="button" size="sm" variant="link" onClick={() => void refetch()}>تلاش دوباره</Button></p>}
        {sections.length > 1 && (
          <div className="space-y-2">
            <Label htmlFor="admin-record-section">نوع رکورد</Label>
            <Select value={resource?.key} onValueChange={setPicked}>
              <SelectTrigger id="admin-record-section" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{sections.map((section) => <SelectItem key={section.key} value={section.key}>{section.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        {resource && <RecordList key={resource.key} base={base} resource={resource} />}
      </DialogContent>
    </Dialog>
  );
}

function itemLabel(detail: string): string {
  return detail.replace(/\b(\d{4}-\d{2}-\d{2})(?: \d{2}:\d{2}:\d{2})?/g,
    (_, day: string) => formatPersianDate(parseIsoDate(day)));
}

function RecordList({ base, resource }: { base: string; resource: Section }) {
  const endpoint = `${base}/${resource.key}`;
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Item | null>(null);
  const cache = useQueryClient();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["admin-records-page", endpoint, page, term],
    queryFn: () => api.get<Page>(endpoint + query({ page, q: term || null })),
    ...PRIVATE_QUERY,
  });
  async function onSaved() {
    setEditing(null);
    await cache.invalidateQueries({ queryKey: ["admin-records-page", endpoint] });
  }
  if (editing && data) {
    return <RecordEditor item={editing} fields={data.fields} endpoint={endpoint} exercisePicker={`${base}/exercises/picker`}
      onCancel={() => setEditing(null)} onSaved={onSaved} />;
  }
  return (
    <div className="space-y-3">
      {data?.available !== false && (
        <form className="flex items-center gap-2" onSubmit={(event) => {
          event.preventDefault();
          setTerm(search.trim());
          setPage(1);
        }}>
          <Input aria-label="جست‌وجوی رکورد" placeholder="جست‌وجوی عنوان یا توضیح…" value={search}
            onChange={(event) => setSearch(event.target.value)} />
          <Button type="submit" variant="outline"><Search /> جست‌وجو</Button>
        </form>
      )}
      {isPending && <p role="status" className="text-sm text-muted-foreground">در حال دریافت رکوردها…</p>}
      {isError && <div role="alert" className="text-sm text-destructive">دریافت رکوردها ناموفق بود. <Button type="button" size="sm" variant="link" onClick={() => void refetch()}>تلاش دوباره</Button></div>}
      {data?.available === false && <p className="rounded-lg bg-muted p-3 text-sm">برای فعال شدن این بخش، به‌روزرسانی مربوط به آن را از «به‌روزرسانی دیتابیس» اجرا کنید.</p>}
      {data?.available && data.items.length === 0 && <p className="rounded-lg bg-muted p-3 text-sm">رکوردی برای نمایش پیدا نشد.</p>}
      {!!data?.items.length && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {data.items.map((item) => (
            <li key={JSON.stringify(item.key)} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="break-words text-sm font-medium">{item.title}</p>
                {item.detail && <p className="mt-1 break-words text-xs text-muted-foreground">{itemLabel(item.detail)}</p>}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(item)}><Pencil /> ویرایش</Button>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || data?.has_more) && (
        <div className="flex items-center justify-between gap-2">
          <Button type="button" size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>قبلی</Button>
          <span className="text-sm text-muted-foreground">صفحهٔ {formatNumber(page)}</span>
          <Button type="button" size="sm" variant="outline" disabled={!data?.has_more} onClick={() => setPage(page + 1)}>بعدی</Button>
        </div>
      )}
    </div>
  );
}

function RecordEditor({ item, fields, endpoint, exercisePicker, onCancel, onSaved }: {
  item: Item;
  fields: Record<string, Field>;
  endpoint: string;
  exercisePicker: string;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const [values, setValues] = useState(item.values);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editable = Object.entries(fields).filter(([key]) => !item.readonly.includes(key));
  const changed = editable.filter(([key]) => JSON.stringify(values[key]) !== JSON.stringify(item.values[key]));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || changed.length === 0) return;
    const changes: Record<string, Value> = {};
    for (const [key, field] of changed) {
      const value = values[key];
      if (field.type === "sets") {
        const sets = value as SetValue[];
        if (sets.some((set) => set.kg === "" || set.reps === "")) {
          setError("وزنه و تکرار هر ست را وارد کنید.");
          return;
        }
        changes[key] = sets.map((set) => ({ kg: Number(set.kg), reps: Number(set.reps) }));
      } else {
        changes[key] = (value === "" && field.nullable) ? null
          : field.type === "number" && value !== null ? Number(value) : value;
      }
    }

    setError("");
    setBusy(true);
    try {
      await api.patch(endpoint, { key: item.key, version: item.version, changes });
      toast.success("اصلاح ثبت شد.");
      await onSaved();
    } catch (reason) {
      setError(getErrorMessage(reason, "ذخیرهٔ تغییرات ممکن نشد."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4 rounded-xl border border-border p-3 sm:p-4" onSubmit={(event) => void save(event)}>
      <div>
        <h3 className="font-semibold">{item.title}</h3>
        {item.detail && <p className="text-xs text-muted-foreground">{itemLabel(item.detail)}</p>}
      </div>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        {editable.map(([key, field]) => (
          <RecordField key={key} field={field} value={values[key]} exercisePicker={exercisePicker}
            onChange={(value) => setValues((current) => ({ ...current, [key]: value }))} />
        ))}
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || changed.length === 0}>{busy && <Loader2 className="animate-spin" />}ذخیرهٔ اصلاح</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>بازگشت به فهرست</Button>
      </div>
    </form>
  );
}

function RecordField({ field, value, onChange, exercisePicker }: {
  field: Field;
  value: Value;
  onChange: (value: Value) => void;
  exercisePicker: string;
}) {
  const id = useId();
  const inputValue = typeof value === "number" || typeof value === "string" ? value : "";
  if (field.type === "date") {
    return (
      <div className="space-y-1">
        {value !== null || !field.nullable
          ? <JalaliDateField id={id} label={field.label} value={typeof value === "string" && value ? value : todayIso()}
              onChange={onChange} pastYears={5} futureYears={3} />
          : <p className="text-sm font-medium">{field.label} · بدون تاریخ</p>}
        {field.nullable && <Button type="button" size="sm" variant="ghost" onClick={() => onChange(value ? null : todayIso())}>
          {value ? "پاک‌کردن تاریخ" : "انتخاب تاریخ"}
        </Button>}
      </div>
    );
  }
  if (field.type === "bool") return (
    <div className="flex items-center gap-3">
      <Switch id={id} checked={value === true} onCheckedChange={onChange} />
      <Label htmlFor={id}>{field.label}</Label>
    </div>
  );
  if (field.type === "sets") return <SetFields label={field.label} sets={Array.isArray(value) ? value as SetValue[] : []} onChange={onChange} />;
  if (field.type === "exercise") return (
    <ExercisePicker endpoint={exercisePicker} onChange={onChange} label={field.label} />
  );
  if (field.type === "weekdays") {
    const days = value as string[] | null;
    return (
      <fieldset className="space-y-1 sm:col-span-2">
        <legend className="text-sm font-medium">{field.label}</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((day) => {
            const checked = days?.includes(day) ?? false;
            return <Button key={day} type="button" size="sm" variant={checked ? "default" : "outline"} aria-pressed={checked}
              onClick={() => onChange(checked ? (days ?? []).filter((name) => name !== day) : [...(days ?? []), day])}>{day}</Button>;
          })}
        </div>
      </fieldset>
    );
  }
  return (
    <div className={field.type === "textarea" ? "space-y-1 sm:col-span-2" : "space-y-1"}>
      <Label htmlFor={id}>{field.label}</Label>
      {field.type === "choice" ? (
        <Select value={String(inputValue)} onValueChange={onChange}>
          <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>{field.options?.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
        </Select>
      ) : field.type === "textarea" ? (
        <textarea id={id} className="w-full rounded-lg border border-input bg-background p-2 text-sm" rows={3}
          maxLength={field.maxLength} value={inputValue} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Input id={id} type={field.type} value={inputValue} maxLength={field.maxLength} min={field.min} max={field.max}
          step={field.type === "number" ? 10 ** -(field.precision ?? 0) : undefined}
          onChange={(event) => onChange(event.target.value)} dir={field.type === "text" ? undefined : "ltr"} />
      )}
      {field.type === "time" && field.nullable && <p className="text-xs text-muted-foreground">ساعت خالی یعنی یادآور خاموش.</p>}
    </div>
  );
}

function ExercisePicker({ endpoint, label, onChange }: { endpoint: string; label: string; onChange: (value: string) => void }) {
  const id = useId();
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState<string | null>(null);
  const [picked, setPicked] = useState("");
  const { data, isError } = useQuery({
    queryKey: ["admin-record-exercises", endpoint, term],
    queryFn: () => api.get<{ items: { id: string; name: string }[] }>(endpoint + query({ q: term })),
    enabled: term !== null,
    ...PRIVATE_QUERY,
  });
  return (
    <div className="space-y-2 sm:col-span-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input id={id} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="نام حرکت در کتابخانه" />
        <Button type="button" variant="outline" onClick={() => setTerm(search.trim())}>جست‌وجو</Button>
      </div>
      {isError && <p role="alert" className="text-sm text-destructive">دریافت حرکت‌ها ناموفق بود.</p>}
      {data && (data.items.length ? (
        <Select value={picked} onValueChange={(id) => { setPicked(id); onChange(id); }}>
          <SelectTrigger className="w-full" aria-label="نتیجهٔ جست‌وجوی حرکت"><SelectValue placeholder="انتخاب حرکت" /></SelectTrigger>
          <SelectContent>{data.items.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
        </Select>
      ) : <p className="text-sm text-muted-foreground">حرکتی پیدا نشد.</p>)}
    </div>
  );
}

function SetFields({ label, sets, onChange }: { label: string; sets: SetValue[]; onChange: (value: SetValue[]) => void }) {
  return (
    <fieldset className="space-y-2 sm:col-span-2">
      <legend className="text-sm font-medium">{label}</legend>
      {sets.map((set, index) => (
        <div key={index} className="flex items-center gap-2">
          <span className="shrink-0 text-xs text-muted-foreground">ست {formatNumber(index + 1)}</span>
          <Input type="number" min={0} max={2000} step={0.01} aria-label={`وزنهٔ ست ${index + 1}`} value={set.kg}
            onChange={(event) => onChange(sets.map((row, i) => i === index ? { ...row, kg: event.target.value } : row))} />
          <Input type="number" min={1} max={1000} aria-label={`تکرار ست ${index + 1}`} value={set.reps}
            onChange={(event) => onChange(sets.map((row, i) => i === index ? { ...row, reps: event.target.value } : row))} />
          <Button type="button" size="icon" variant="ghost" aria-label={`برداشتن ست ${index + 1}`} onClick={() => onChange(sets.filter((_, i) => i !== index))}><X /></Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" disabled={sets.length >= 100}
        onClick={() => onChange([...sets, { kg: "", reps: "" }])}>افزودن ست</Button>
    </fieldset>
  );
}
