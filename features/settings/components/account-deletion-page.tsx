"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { AuthShell } from "@/features/authentication/components/auth-shell";
import { useAuthContext } from "@/features/authentication/hooks/use-auth-context";
import { api } from "@/lib/api/client";
import { toPersianDigits } from "@/lib/persian";
import { isViewAsTab } from "@/lib/view-as";

type DeletionRequest = { ticket_number: number };

const path = "/account-deletion";
const emailLink = `mailto:gymlicapp@gmail.com?subject=${encodeURIComponent("درخواست حذف حساب جیم‌لیک")}`;

export function AccountDeletionPage() {
  const { data: account, isPending: checkingAccount } = useAuthContext();
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const canRequest = !!account && !account.isSuspended && !isViewAsTab();
  const key = ["account-deletion", account?.userId];
  const status = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ request: DeletionRequest | null }>(path),
    enabled: canRequest,
    retry: false,
    meta: { persist: false },
  });
  const submit = useMutation({
    mutationFn: () => api.post<DeletionRequest>(path, { confirmed: true }),
    onSuccess: request => client.setQueryData(key, { request }),
  });

  return (
    <AuthShell title="درخواست حذف حساب جیم‌لیک"
      description="برای حذف حساب و اطلاعات وابسته‌اش، درخواستت را برای پشتیبانی جیم‌لیک ثبت کن.">
      <div className="space-y-4 text-sm">
        <p>با تکمیل حذف، دسترسی به حساب و داده‌هایی مانند برنامه‌ها، سوابق تمرین یا اطلاعات باشگاهی که مالک آن هستی از بین می‌رود. پشتیبانی درخواست و اطلاعات وابسته را بررسی می‌کند. نگهداری بعضی سوابق ممکن است برای تکالیف قانونی لازم باشد.</p>
        {checkingAccount || (canRequest && status.isPending) ? (
          <p role="status">در حال بررسی حساب و درخواست…</p>
        ) : !account ? (
          <Button asChild className="min-h-11 w-full">
            <Link href="/login/?next=account-deletion">ورود و ثبت درخواست</Link>
          </Button>
        ) : canRequest && (
          status.data?.request ? (
            <p role="status" className="rounded-lg border border-border p-3">
              درخواست ثبت شده است. شمارهٔ پیگیری {toPersianDigits(status.data.request.ticket_number)}
            </p>
          ) : status.isError ? (
            <div className="space-y-2">
              <p role="alert">بررسی درخواست انجام نشد. دوباره تلاش کن یا به پشتیبانی ایمیل بزن.</p>
              <Button type="button" variant="outline" onClick={() => void status.refetch()}>بررسی دوباره</Button>
            </div>
          ) : (
            <Button type="button" variant="destructive" className="min-h-11 w-full" onClick={() => setConfirming(true)}>
              ثبت درخواست حذف حساب
            </Button>
          )
        )}
        <p className="text-muted-foreground">
          اگر به حساب دسترسی نداری یا به پیگیری نیاز داری، از{" "}
          <a href={emailLink} className="font-medium text-primary underline">ایمیل پشتیبانی جیم‌لیک</a>
          {" "}کمک بگیر.
        </p>
        <Link href="/page/?slug=privacy" className="text-primary underline">حریم خصوصی</Link>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="درخواست حذف حساب ثبت شود؟"
        description="این درخواست برای بررسی به تیم جیم‌لیک می‌رسد. پس از تکمیل حذف، حساب و داده‌های وابسته قابل استفاده نخواهند بود."
        confirmLabel="ثبت درخواست"
        errorMessage="ثبت درخواست انجام نشد. دوباره تلاش کن."
        onConfirm={async () => { if (canRequest) await submit.mutateAsync(); }}
      />
    </AuthShell>
  );
}
