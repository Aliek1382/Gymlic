"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { JalaliDateField } from "@/components/ui/jalali-date-field";
import { workoutToday } from "@/features/athletes/utils/workout-period";
import { api, type ListResponse } from "@/lib/api/client";
import { downloadCsv } from "@/lib/download-csv";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate } from "@/lib/iso-date";
import { formatNumber, formatPersianDate, toAsciiDigits } from "@/lib/persian";
import { isViewAsTab } from "@/lib/view-as";

const categories = { rent: "اجاره", payroll: "حقوق", utilities: "آب، برق و خدمات", equipment: "تجهیزات", other: "سایر" };
type ExpenseCategory = keyof typeof categories;
type Expense = { id: string; title: string; category: ExpenseCategory; amount_toman: number; occurred_at: string };

export function ClubExpensesPanel({ clubId, income, period }: {
  clubId: string; income?: number; period: { from: string; to: string } | null;
}) {
  const client = useQueryClient();
  const key = ["club-expenses", clubId];
  const path = `/clubs/${clubId}/expenses`;
  const list = useQuery({ queryKey: key, queryFn: () => api.get<ListResponse<Expense>>(path), meta: { persist: false }, retry: false });
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [removing, setRemoving] = useState<Expense | null>(null);
  const visible = (list.data?.items ?? []).filter(row => !period || (row.occurred_at >= period.from && row.occurred_at <= period.to));
  const total = visible.reduce((sum, row) => sum + row.amount_toman, 0);
  const refresh = () => client.invalidateQueries({ queryKey: key });
  const viewOnly = isViewAsTab();

  return <Card className="p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <CardTitle>هزینه‌ها و گردش مالی</CardTitle>
      {list.isSuccess && !viewOnly && <Button type="button" onClick={() => setEditing("new")}>ثبت هزینه</Button>}
    </div>
    {list.isLoading && <p role="status" className="text-sm">در حال دریافت هزینه‌ها…</p>}
    {list.isError && <p role="alert" className="text-sm text-destructive">{getErrorMessage(list.error, "دریافت هزینه‌ها انجام نشد.")}</p>}
    {list.isSuccess && <>
      {income !== undefined && <div className="grid gap-2 sm:grid-cols-3">
        {[
          ["کل دریافتی‌ها", income],
          ["هزینه‌های ثبت‌شده", total],
          ["ماندهٔ گردش مالی", income - total],
        ].map(([title, amount]) => <div key={title} className="rounded-lg border p-2">
          <p className="text-xs text-muted-foreground">{title}</p>
          <p className="text-sm font-semibold">{formatNumber(Number(amount))} تومان</p>
        </div>)}
      </div>}
      <p className="text-xs text-muted-foreground">محاسبهٔ مانده بر اساس دریافتی و هزینهٔ ثبت‌شده در بازهٔ تاریخ انتخابی است.</p>
      {visible.length ? <>
        <div className="flex justify-end">
          <Button type="button" size="sm" variant="outline" onClick={() => downloadCsv("gymlic-club-expenses.csv", [
            ["تاریخ میلادی", "عنوان", "نوع", "مبلغ (تومان)"],
            ...visible.map(row => [row.occurred_at, row.title, categories[row.category], row.amount_toman]),
          ])}>خروجی هزینه‌ها</Button>
        </div>
        <ul className="divide-y">
          {visible.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <div>
              <p className="font-medium">{row.title} · {formatNumber(row.amount_toman)} تومان</p>
              <p className="text-xs text-muted-foreground">{categories[row.category]} · {formatPersianDate(parseIsoDate(row.occurred_at))}</p>
            </div>
            {!viewOnly && <div className="flex gap-1">
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(row)}>ویرایش</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setRemoving(row)}>حذف</Button>
            </div>}
          </li>)}
        </ul>
      </> : <p className="text-sm text-muted-foreground">در این بازه هزینه‌ای ثبت نشده است.</p>}
    </>}
    <Dialog open={!!editing} onOpenChange={open => { if (!open) setEditing(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing === "new" ? "ثبت هزینه" : "ویرایش هزینه"}</DialogTitle>
          <DialogDescription>مبلغ پرداختی باشگاه را به تومان وارد کنید.</DialogDescription>
        </DialogHeader>
        {editing && <ExpenseForm key={editing === "new" ? "new" : editing.id} option={editing} path={path}
          done={async () => { await refresh(); setEditing(null); }} />}
      </DialogContent>
    </Dialog>
    <ConfirmDialog open={!!removing} onOpenChange={open => { if (!open) setRemoving(null); }}
      title="حذف هزینه" description={removing?.title ?? ""} confirmLabel="حذف"
      errorMessage="حذف هزینه انجام نشد." onConfirm={async () => {
        if (!removing) return;
        await api.delete(`${path}/${removing.id}`);
        await refresh();
      }} />
  </Card>;
}

function ExpenseForm({ option, path, done }: { option: Expense | "new"; path: string; done: () => Promise<void> }) {
  const [title, setTitle] = useState(option === "new" ? "" : option.title);
  const [category, setCategory] = useState<ExpenseCategory>(option === "new" ? "other" : option.category);
  const [amount, setAmount] = useState(option === "new" ? "" : String(option.amount_toman));
  const [date, setDate] = useState(option === "new" ? workoutToday() : option.occurred_at);
  const save = useMutation({
    mutationFn: () => {
      const row = { title: title.trim(), amount_toman: Number(amount), category, occurred_at: date };
      return option === "new" ? api.post(path, row) : api.put(`${path}/${option.id}`, row);
    },
    onSuccess: async () => { await done(); toast.success("هزینه ثبت شد."); },
    onError: error => toast.error(getErrorMessage(error, "ذخیرهٔ هزینه انجام نشد.")),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (title.trim() && Number(amount) > 0 && !save.isPending) save.mutate();
  }

  return <form className="space-y-3" onSubmit={submit}>
    <label className="grid gap-1 text-sm">عنوان هزینه<Input required maxLength={150} value={title} onChange={event => setTitle(event.target.value)} /></label>
    <label className="grid gap-1 text-sm">نوع هزینه
      <select className="rounded-lg border bg-background p-2" value={category} onChange={event => setCategory(event.target.value as ExpenseCategory)}>
        {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    <label className="grid gap-1 text-sm">مبلغ (تومان)
      <Input required inputMode="numeric" value={amount} maxLength={14} onChange={event => setAmount(toAsciiDigits(event.target.value).replace(/\D/g, ""))} />
    </label>
    <JalaliDateField id="expense-date" label="تاریخ هزینه" value={date} onChange={setDate} />
    <Button type="submit" disabled={!title.trim() || Number(amount) < 1 || save.isPending}>ذخیرهٔ هزینه</Button>
  </form>;
}
