"use client";

import { MembershipPaymentConfirmation } from "./membership-payment-confirmation";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, ReceiptText, X } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DiscountCodesManager } from "@/features/admin/components/discount-codes-manager";
import { RoleGate } from "@/features/authentication/components/role-gate";
import { useAuthContext } from "@/features/authentication/hooks/use-auth-context";
import { EmptyState } from "@/features/dashboard/components/shared/empty-state";
import { ErrorState } from "@/features/dashboard/components/shared/error-state";
import { PaymentFlags, waitingDays } from "@/features/finance/components/payment-form-bits";
import { ReceiptViewer } from "@/features/finance/components/receipt-viewer";
import { getErrorMessage } from "@/lib/get-error-message";
import { formatNumber, formatPersianDate, formatToman } from "@/lib/persian";
import {
  approveMemberPayment,
  createClubDiscount,
  deleteClubDiscount,
  listClubDiscounts,
  listClubMemberPayments,
  rejectMemberPayment,
  updateClubDiscount,
  type ClubMemberPayment,
  type MemberPaymentStatus,
} from "../services/member-payments-service";

const STATUS_LABEL: Record<MemberPaymentStatus, string> = {
  pending: "در انتظار",
  approved: "تأییدشده",
  rejected: "ردشده",
};
const STATUS_VARIANT: Record<MemberPaymentStatus, "warning" | "success" | "destructive"> = {
  pending: "warning",
  approved: "success",
  rejected: "destructive",
};

const parseDate = (value: string) => new Date(value.replace(" ", "T"));

/** Membership fees athletes say they paid by card: check the receipt, then approve or reject. */
export function ClubMemberPaymentsPage() {
  const requestedPayment = useSearchParams().get("payment") || null;
  const { data: context } = useAuthContext();
  const clubId = context?.activeMembership?.clubId ?? "";
  const { data, isLoading, isError } = useQuery({
    queryKey: ["member-payments", "club", clubId, requestedPayment],
    queryFn: () => listClubMemberPayments(clubId, requestedPayment),
    enabled: clubId.length > 0,
  });
  const [tab, setTab] = useState("payments");
  const [selectedFilter, setFilter] = useState<"pending" | "reviewed">("pending");

  const rows = data?.items ?? [];
  const linkedPayment = rows.find((row) => row.id === requestedPayment);
  const linkedPaymentId = linkedPayment?.id;
  const filter = linkedPayment
    ? linkedPayment.status === "pending" ? "pending" : "reviewed"
    : selectedFilter;
  const pendingCount = rows.filter((r) => r.status === "pending").length;
  const shown = rows.filter((r) => (filter === "pending" ? r.status === "pending" : r.status !== "pending"));

  useEffect(() => {
    if (!linkedPaymentId) return;
    const frame = requestAnimationFrame(() => {
      const row = document.getElementById(`member-payment-${linkedPaymentId}`);
      row?.scrollIntoView({ block: "nearest", inline: "nearest" });
      row?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [linkedPaymentId, filter]);

  function dismissPaymentLink() {
    if (!requestedPayment) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("payment");
    window.history.replaceState(null, "", url);
  }

  return (
    <RoleGate allow={["club"]}>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold text-foreground">پرداخت‌های اعضا</h1>
          <p className="text-sm text-muted-foreground">
            شهریه‌هایی که ورزشکاران با کارت‌به‌کارت پرداخت و ثبت کرده‌اند. بعد از دیدن واریز در حساب
            بانکی، تأیید کنید تا عضویتشان تمدید شود و مبلغ در «درآمد باشگاه» ثبت شود. شمارهٔ کارت
            باشگاه را از «تنظیمات ← دریافت پرداخت» بگذارید.
          </p>
        </div>

        {isLoading ? (
          <Skeleton className="h-64 w-full rounded-2xl" />
        ) : isError || !data ? (
          <ErrorState message="دریافت پرداخت‌ها با خطا مواجه شد." />
        ) : !data.ready ? (
          <Card className="py-5">
            <p className="px-6 text-sm text-muted-foreground">پرداخت شهریه از سایت هنوز فعال نشده است.</p>
          </Card>
        ) : (
          <Tabs
            value={requestedPayment ? "payments" : tab}
            onValueChange={(value) => {
              dismissPaymentLink();
              setTab(value);
            }}
            className="space-y-4"
          >
            <TabsList>
              <TabsTrigger value="payments">پرداخت‌ها</TabsTrigger>
              <TabsTrigger value="codes">کدهای تخفیف</TabsTrigger>
            </TabsList>
            <TabsContent value="codes" className="space-y-4">
              <p className="text-sm text-muted-foreground">
                کدهایی که خودتان برای طرح‌های عضویت می‌سازید؛ ورزشکار هنگام پرداخت وارد می‌کند و مبلغ با
                تخفیف حساب می‌شود (و همان مبلغ در درآمد باشگاه ثبت می‌شود). هر پرداختِ در انتظار یا
                تأییدشده یک بار استفاده حساب می‌شود؛ پرداختی که رد شود، استفاده‌اش برمی‌گردد. کدی که کل
                مبلغ را بپوشاند پذیرفته نمی‌شود.
              </p>
              <DiscountCodesManager
                config={{
                  queryKey: ["member-payments", "club-discounts", clubId],
                  load: () => listClubDiscounts(clubId),
                  create: (input) => createClubDiscount(clubId, input),
                  update: (id, input) => updateClubDiscount(clubId, id, input),
                  remove: (id) => deleteClubDiscount(clubId, id),
                  onceLabel: "هر عضو فقط یک بار",
                  onceBadge: "یک بار برای هر عضو",
                  notReady: "به‌روزرسانی «کد تخفیف برای طرح‌های عضویت باشگاه و فاکتورهای مربی» را از صفحهٔ «به‌روزرسانی دیتابیس» پنل مدیریت اجرا کنید.",
                  emptyText: "با «کد جدید» اولین کد را بسازید.",
                  maxPercent: 99,
                }}
              />
            </TabsContent>
            <TabsContent value="payments">
              <Card className="gap-4 py-5">
                <div className="flex gap-2 px-6">
                  {(["pending", "reviewed"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={filter === value}
                      onClick={() => {
                        dismissPaymentLink();
                        setFilter(value);
                      }}
                      className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                        filter === value
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {value === "pending" ? `در انتظار (${formatNumber(pendingCount)})` : "بررسی‌شده"}
                    </button>
                  ))}
                </div>
                {requestedPayment && !linkedPayment && (
                  <p role="status" className="px-6 text-sm text-muted-foreground">
                    این درخواست در فهرست پرداخت‌های باشگاه در دسترس نیست.
                  </p>
                )}
                {shown.length === 0 ? (
                  <div className="px-6">
                    <EmptyState
                      icon={ReceiptText}
                      title="پرداختی وجود ندارد."
                      description="با ثبت پرداخت توسط ورزشکاران، اینجا نمایش داده می‌شود."
                    />
                  </div>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>ورزشکار</TableHead>
                        <TableHead>طرح و مبلغ</TableHead>
                        <TableHead>کد پیگیری</TableHead>
                        <TableHead>رسید</TableHead>
                        <TableHead>تاریخ ثبت</TableHead>
                        <TableHead>وضعیت</TableHead>
                        {filter === "pending" && <TableHead>اقدام</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shown.map((payment) => (
                        <PaymentRow
                          key={payment.id}
                          payment={payment}
                        clubName={context?.activeMembership?.clubName ?? "باشگاه"}
                          clubId={clubId}
                          showActions={filter === "pending"}
                          highlighted={payment.id === linkedPaymentId}
                        />
                      ))}
                    </TableBody>
                  </Table>
                )}
              </Card>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </RoleGate>
  );
}

function PaymentRow({
  payment,
  clubName,
  clubId,
  showActions,
  highlighted,
}: {
  payment: ClubMemberPayment;
  clubName: string;
  clubId: string;
  showActions: boolean;
  highlighted: boolean;
}) {
  const name = [payment.first_name, payment.last_name].filter(Boolean).join(" ") || "—";

  return (
    <TableRow
      id={`member-payment-${payment.id}`}
      tabIndex={highlighted ? -1 : undefined}
      className={highlighted ? "scroll-mt-24 bg-primary/10 hover:bg-primary/10 focus-visible:outline focus-visible:outline-primary" : undefined}
    >
      <TableCell>
        <p className="font-medium text-foreground">{name}</p>
        {payment.phone && (
          <p dir="ltr" className="text-end text-xs text-muted-foreground">
            {payment.phone}
          </p>
        )}
      </TableCell>
      <TableCell className="text-muted-foreground">
        {payment.plan_name}
        <p className="text-xs">
          {formatToman(payment.amount_toman)} تومان · {formatNumber(payment.duration_days)} روز
        </p>
        {!!payment.discount_toman && payment.discount_toman > 0 && (
          <p className="text-xs">
            {payment.list_price_toman != null && (
              <span className="line-through">{formatToman(payment.list_price_toman)}</span>
            )}{" "}
            با کد <span dir="ltr" className="font-mono">{payment.discount_code ?? "—"}</span>
          </p>
        )}
        {payment.note && <p className="max-w-48 truncate text-xs">«{payment.note}»</p>}
      </TableCell>
      <TableCell className="text-muted-foreground">
        <div className="space-y-1">
          <p dir="ltr" className="text-end font-mono text-xs text-foreground">
            {payment.tracking_code}
          </p>
          <p className="text-xs">
            کارت ••••{" "}
            <span dir="ltr" className="font-mono">
              {payment.card_last4}
            </span>
          </p>
          {payment.paid_at && <p className="text-xs">واریز: {formatPersianDate(parseDate(payment.paid_at))}</p>}
          {payment.duplicate_tracking && <Badge variant="warning">کد پیگیری تکراری</Badge>}
          <PaymentFlags
            mismatch={payment.amount_mismatch}
            paidAmount={payment.paid_amount_toman}
            expected={payment.amount_toman}
          />
        </div>
      </TableCell>
      <TableCell className="text-muted-foreground">
        {payment.has_receipt ? (
          <ReceiptViewer
            requestId={payment.id}
            kind="membership-payment"
            isPdf={payment.receipt_is_pdf}
            expiresAt={payment.receipt_expires_at}
            canDelete
          />
        ) : payment.receipt_purged_at ? (
          <span className="text-xs">حذف شده</span>
        ) : (
          "—"
        )}
      </TableCell>
      <TableCell className="text-muted-foreground">
        {formatPersianDate(parseDate(payment.created_at))}
        {payment.status === "pending" && waitingDays(payment.created_at) >= 1 && (
          <p className="text-xs font-medium text-warning">
            {formatNumber(waitingDays(payment.created_at))} روز در انتظار
          </p>
        )}
      </TableCell>
      <TableCell>
        <Badge variant={STATUS_VARIANT[payment.status]}>{STATUS_LABEL[payment.status]}</Badge>
        <MembershipPaymentConfirmation payment={payment} clubName={clubName} memberName={name} />
        {payment.review_note && <p className="mt-1 max-w-40 truncate text-xs text-muted-foreground">{payment.review_note}</p>}
      </TableCell>
      {showActions && (
        <TableCell>
          <ReviewActions payment={payment} clubId={clubId} />
        </TableCell>
      )}
    </TableRow>
  );
}

function ReviewActions({ payment, clubId }: { payment: ClubMemberPayment; clubId: string }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"approve" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  function close() {
    setMode(null);
    setNote("");
  }

  async function confirm() {
    setBusy(true);
    try {
      if (mode === "approve") {
        await approveMemberPayment(payment.id, note.trim() || undefined);
        toast.success("پرداخت تأیید و عضویت تمدید شد.");
      } else {
        await rejectMemberPayment(payment.id, note.trim() || undefined);
        toast.success("پرداخت رد شد و به ورزشکار اطلاع داده شد.");
      }
      close();
      void queryClient.invalidateQueries({ queryKey: ["member-payments", "club", clubId] });
      // A member's expiry changed, and the club's revenue gained an entry.
      void queryClient.invalidateQueries({ queryKey: ["club-members"] });
      void queryClient.invalidateQueries({ queryKey: ["club-revenue"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (error) {
      toast.error(getErrorMessage(error, "ثبت تصمیم با خطا مواجه شد."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={() => setMode("approve")}>
          <Check />
          تایید
        </Button>
        <Button size="sm" variant="destructive" onClick={() => setMode("reject")}>
          <X />
          رد
        </Button>
      </div>
      <Dialog open={mode !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mode === "approve" ? "تأیید پرداخت شهریه" : "رد پرداخت شهریه"}</DialogTitle>
            <DialogDescription>
              {mode === "approve"
                ? `اول مطمئن شوید ${formatToman(payment.amount_toman)} تومان با این کد پیگیری به حساب باشگاه نشسته است. عضویت ${formatNumber(payment.duration_days)} روز تمدید می‌شود (از انقضای فعلی، یا از امروز اگر تمام شده)، و مبلغ در درآمد باشگاه ثبت می‌شود.`
                : "ورزشکار دلیل شما را در اعلان می‌بیند و می‌تواند دوباره پرداخت را ثبت کند."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="member-payment-note">یادداشت (اختیاری)</Label>
            <Input
              id="member-payment-note"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={mode === "approve" ? "یادداشت داخلی" : "مثلاً: واریزی با این کد به حساب من نرسیده است."}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={busy}>
              انصراف
            </Button>
            <Button variant={mode === "reject" ? "destructive" : "default"} onClick={confirm} disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}
              {mode === "approve" ? "تایید و تمدید" : "رد پرداخت"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
