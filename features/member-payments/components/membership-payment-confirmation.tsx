"use client";

import { Button } from "@/components/ui/button";
import { formatNumber, formatPersianDate } from "@/lib/persian";
import { parseIsoDate } from "@/lib/iso-date";
import { toast } from "sonner";
import type { MyMemberPayment } from "../services/member-payments-service";

export function MembershipPaymentConfirmation({ payment, clubName, memberName }: {
  payment: MyMemberPayment; clubName: string; memberName?: string;
}) {
  if (payment.status !== "approved") return null;

  function print() {
    const popup = window.open("", "_blank");
    if (!popup) {
      toast.error("برای چاپ تأییدیه، اجازهٔ باز شدن پنجرهٔ جدید را بدهید.");
      return;
    }
    popup.opener = null;
    const doc = popup.document;
    doc.documentElement.lang = "fa";
    doc.documentElement.dir = "rtl";
    doc.title = "تأییدیه پرداخت عضویت";
    const style = doc.createElement("style");
    style.textContent = "body{font:16px/2 system-ui,sans-serif;max-width:42rem;margin:3rem auto;padding:0 1rem;color:#172337}dl{border:1px solid #aaa;padding:1rem}dt{font-weight:bold}dd{margin:0 0 .75rem;overflow-wrap:anywhere}small{color:#394150}";
    doc.head.append(style);
    const heading = doc.createElement("h1");
    heading.textContent = doc.title;
    const fields = doc.createElement("dl");
    const row = (label: string, value: string) => {
      const term = doc.createElement("dt");
      const detail = doc.createElement("dd");
      term.textContent = label;
      detail.textContent = value;
      fields.append(term, detail);
    };
    row("باشگاه", clubName);
    if (memberName) row("عضو", memberName);
    row("طرح عضویت", payment.plan_name);
    row("مبلغ تأییدشده", `${formatNumber(payment.amount_toman)} تومان`);
    if (payment.reviewed_at) row("تاریخ تأیید", formatPersianDate(parseIsoDate(payment.reviewed_at.slice(0, 10))));
    row("کد پیگیری بانکی", payment.tracking_code);
    row("شناسه پرداخت جیم‌لیک", payment.id);
    const note = doc.createElement("small");
    note.textContent = "این تأییدیه برای پرداخت عضویت در جیم‌لیک است.";
    doc.body.append(heading, fields, note);
    popup.focus();
    popup.print();
  }

  return <Button type="button" size="sm" variant="ghost" onClick={print}>چاپ تأییدیه پرداخت</Button>;
}
