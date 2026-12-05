"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { inviteUrl } from "@/lib/invite-share";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { InviteShareButtons } from "@/components/ui/invite-share-buttons";
import { Input } from "@/components/ui/input";
import { api, fullName } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { isViewAsTab } from "@/lib/view-as";

type Staff = { id: string; status: "active" | "pending" | "suspended"; first_name: string | null; last_name: string | null };
type Invite = { id: string; code: string; first_name: string };
type StaffList = { members: Staff[]; invites: Invite[] };

export function ClubStaffPanel({ clubId }: { clubId: string }) {
  const client = useQueryClient();
  const path = `/clubs/${clubId}/staff`;
  const key = ["club-staff", clubId];
  const list = useQuery({ queryKey: key, queryFn: () => api.get<StaffList>(path), meta: { persist: false } });
  const [name, setName] = useState("");
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; action: () => Promise<unknown> } | null>(null);
  const viewOnly = isViewAsTab();
  const invite = useMutation({
    mutationFn: () => api.post(`${path}/invites`, { name: name.trim() }),
    onSuccess: async () => {
      setName("");
      await client.invalidateQueries({ queryKey: key });
      toast.success("لینک دعوت پذیرش آماده شد.");
    },
    onError: error => toast.error(getErrorMessage(error, "ساخت دعوت انجام نشد.")),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() && !invite.isPending && !viewOnly) invite.mutate();
  }

  return <Card className="p-4">
    <CardTitle>کارکنان پذیرش</CardTitle>
    <p className="text-sm text-muted-foreground">پذیرش با حساب جداگانه به امور اعضا، کلاس‌ها و بررسی پرداخت‌ها دسترسی دارد. مدیریت حساب‌های پذیرش و تغییر حساب بانکی دریافت شهریه در اختیار مالک است.</p>
    {!viewOnly && <form className="flex flex-wrap items-end gap-2" onSubmit={submit}>
      <label className="grid gap-1 text-sm">نام مسئول پذیرش
        <Input required maxLength={120} value={name} onChange={event => setName(event.target.value)} />
      </label>
      <Button type="submit" disabled={!name.trim() || invite.isPending}>ساخت لینک دعوت پذیرش</Button>
    </form>}
    {list.isLoading && <p role="status" className="text-sm">در حال دریافت کارکنان…</p>}
    {list.isError && <p role="alert" className="text-sm text-destructive">{getErrorMessage(list.error, "دریافت کارکنان انجام نشد.")}</p>}
    {list.data?.members.map(staff => {
      const name = fullName(staff.first_name, staff.last_name, "پذیرش");
      const active = staff.status === "active";
      return <div key={staff.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
        <p>{name} · {active ? "فعال" : "غیرفعال"}</p>
        {!viewOnly && <Button type="button" size="sm" variant="outline" onClick={() => setConfirm({
          title: active ? `تعلیق دسترسی ${name}` : `فعال‌سازی دسترسی ${name}`,
          action: () => api.patch(`${path}/${staff.id}`, { status: active ? "suspended" : "active" }),
        })}>{active ? "تعلیق دسترسی" : "فعال‌سازی دسترسی"}</Button>}
      </div>;
    })}
    {list.data?.invites.map(row => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
      <p>{row.first_name} · در انتظار پذیرش دعوت</p>
      {!viewOnly && <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={async () => {
          try {
            await navigator.clipboard.writeText(inviteUrl(row.code));
            toast.success("لینک دعوت کپی شد.");
          } catch {
            setSharingId(row.id);
          }
        }}>کپی لینک دعوت</Button>
        <Button type="button" size="sm" variant="outline" aria-expanded={sharingId === row.id}
          onClick={() => setSharingId(id => id === row.id ? null : row.id)}>
          اشتراک لینک
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setConfirm({
          title: `لغو دعوت ${row.first_name}`,
          action: () => api.post(`/invitations/${row.id}/revoke`),
        })}>لغو دعوت</Button>
      </div>}
      {!viewOnly && sharingId === row.id && <div className="w-full space-y-2">
        <Input aria-label="لینک دعوت پذیرش" readOnly dir="ltr" value={inviteUrl(row.code)}
          onFocus={event => event.currentTarget.select()} />
        <InviteShareButtons link={inviteUrl(row.code)} />
      </div>}
    </div>)}
    {list.isSuccess && !list.data.members.length && !list.data.invites.length &&
      <p className="text-sm text-muted-foreground">هنوز مسئول پذیرش یا دعوت فعالی ثبت نشده است.</p>}
    <ConfirmDialog open={!!confirm} onOpenChange={open => { if (!open) setConfirm(null); }}
      title={confirm?.title ?? ""} description="تغییر پس از تأیید اعمال می‌شود."
      confirmLabel="تأیید" errorMessage="تغییر دسترسی انجام نشد."
      onConfirm={async () => { await confirm?.action(); await client.invalidateQueries({ queryKey: key }); }} />
  </Card>;
}
