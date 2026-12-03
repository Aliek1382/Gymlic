"use client";

import { History } from "lucide-react";

import { Card, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatNumber, formatPersianDate, formatRelativeTime, formatToman, toPersianDigits } from "@/lib/persian";
import { useQuery } from "@tanstack/react-query";

import { listAdminActivity } from "../services/admin-service";
import { PLAN_ACTION_LABEL } from "./plan-account-dialog";
import { EmptyState } from "@/features/dashboard/components/shared/empty-state";

const ADMIN_ACTIONS = [
  "subscription_activated",
  "payment_request_rejected",
  "club_status_changed",
  "profile_suspended_changed",
  "profile_edited_by_admin",
  // What the backend actually writes for these two; the names above never
  // matched, so suspensions and profile edits were missing from this page.
  "profile_suspension_changed",
  "profile_updated",
  "settings_updated",
  "library_item_created",
  "library_item_updated",
  "library_item_deleted",
  "library_item_published",
  "point_rule_updated",
  "points_adjusted",
  "user_role_changed",
  "admin_granted",
  "admin_revoked",
  "password_set_by_admin",
  "migration_run",
  "backup_downloaded",
  "delivery_retried",
  "sessions_revoked",
  "user_deleted",
  "club_deleted",
  "trash_restored",
  "trash_purged",
  "errors_resolved",
  "errors_cleared",
  "storage_cleaned",
  "trainer_verification",
  "plan_tier_set",
  "account_access_set",
  "weekly_report_sent",
  "user_viewed_as",
  "two_factor_enabled",
  "login_unlocked",
  "admin_role_saved",
  "admin_role_deleted",
  // Written on approval all along, but never listed here.
  "payment_request_approved",
  "subscription_renewed",
  "subscription_gifted",
  "subscription_set",
  "subscriptions_gifted",
  "discount_code_saved",
  "discount_code_deleted",
  "data_exported",
  "broadcast_sent",
  "broadcast_scheduled",
  "broadcast_cancelled",
  "support_replied",
  "support_status_changed",
  "page_saved",
  "page_deleted",
  "content_published",
  "content_saved",
  "content_deleted",
  "managed_record_updated",
  "club_profile_updated",
  "exercise_media_changed",
  // Plans and limits (PlanAccountsController, trainer billing).
  "plan_activate",
  "plan_switch_plan",
  "plan_dates",
  "plan_extend",
  "plan_override",
  "plan_reactivate",
  "plan_revoke_invites",
  "trainer_payment_approved",
  "trainer_payment_rejected",
  "trainer_subscription_granted",
  // Written by the trainer, not an admin: each file they download.
  "report_excel_export",
  "trainer_data_export",
  "trainer_gift_code",
];

const ACTION_LABEL: Record<string, string> = {
  ...PLAN_ACTION_LABEL,
  club_profile_updated: "ویرایش پروفایل باشگاه",
  managed_record_updated: "اصلاح دادهٔ ورزشکار یا عضویت",
  subscription_activated: "فعال‌سازی اشتراک باشگاه",
  payment_request_rejected: "رد درخواست پرداخت",
  club_status_changed: "تغییر وضعیت باشگاه",
  profile_suspended_changed: "تغییر وضعیت مسدودی حساب",
  profile_edited_by_admin: "ویرایش پروفایل توسط مدیر",
  profile_suspension_changed: "تغییر وضعیت مسدودی حساب",
  profile_updated: "ویرایش پروفایل توسط مدیر",
  settings_updated: "تغییر تنظیمات سایت",
  library_item_created: "افزودن به کتابخانه",
  library_item_updated: "ویرایش مورد کتابخانه",
  library_item_deleted: "حذف از کتابخانه",
  library_item_published: "انتقال به بانک عمومی",
  point_rule_updated: "تغییر قانون امتیاز",
  points_adjusted: "امتیاز دستی به مربی",
  user_role_changed: "تغییر نقش کاربر",
  admin_granted: "دادن دسترسی مدیریت",
  admin_revoked: "برداشتن دسترسی مدیریت",
  password_set_by_admin: "تعیین رمز جدید توسط مدیر",
  migration_run: "اجرای به‌روزرسانی دیتابیس",
  backup_downloaded: "دانلود نسخهٔ پشتیبان",
  delivery_retried: "ارسال دوبارهٔ پیامک/ایمیل",
  sessions_revoked: "خارج‌کردن کاربر از دستگاه‌ها",
  user_deleted: "حذف حساب (به سطل زباله)",
  club_deleted: "حذف باشگاه (به سطل زباله)",
  trash_restored: "بازگرداندن از سطل زباله",
  trash_purged: "پاک‌کردن همیشگی از سطل زباله",
  errors_resolved: "رفع‌شده‌کردن خطاها",
  errors_cleared: "پاک‌کردن خطاهای رفع‌شده",
  storage_cleaned: "پاک‌کردن فایل‌های بی‌استفاده",
  trainer_verification: "بررسی مدارک مربی",
  plan_tier_set: "تعیین سطح پلن",
  account_access_set: "دسترسی اختصاصی",
  weekly_report_sent: "ارسال گزارش هفتگی",
  user_viewed_as: "دیدن پنل کاربر (فقط‌خواندنی)",
  two_factor_enabled: "روشن‌کردن ورود دومرحله‌ای",
  login_unlocked: "باز کردن قفل ورود",
  admin_role_saved: "ذخیرهٔ نقش مدیریتی",
  admin_role_deleted: "حذف نقش مدیریتی",
  payment_request_approved: "تأیید درخواست پرداخت",
  subscription_renewed: "تمدید دستی اشتراک",
  subscription_gifted: "روز هدیه به اشتراک",
  subscription_set: "تنظیم دستی اشتراک",
  subscriptions_gifted: "روز هدیه به همهٔ اشتراک‌ها",
  discount_code_saved: "ذخیرهٔ کد تخفیف",
  discount_code_deleted: "حذف کد تخفیف",
  data_exported: "دانلود خروجی Excel",
  broadcast_sent: "ارسال اعلان همگانی",
  broadcast_scheduled: "زمان‌بندی اعلان همگانی",
  broadcast_cancelled: "لغو اعلان زمان‌بندی‌شده",
  support_replied: "پاسخ به تیکت پشتیبانی",
  support_status_changed: "تغییر وضعیت تیکت پشتیبانی",
  page_saved: "ذخیرهٔ صفحهٔ متنی",
  page_deleted: "حذف صفحهٔ متنی",
  content_published: "انتشار محتوای آماده",
  content_saved: "ذخیرهٔ محتوای آماده",
  content_deleted: "حذف محتوای آماده",
  exercise_media_changed: "عکس یا ویدیوی حرکت",
};

const EXPORT_LABEL: Record<string, string> = {
  users: "کاربران",
  payments: "پرداخت‌ها",
  subscriptions: "اشتراک‌ها",
  revenue: "گزارش ماهانه",
};

/** What a finance action was about, for the "مربوط به" column. */
function billingDetail(log: { action: string; metadata: Record<string, unknown> }): string {
  const m = log.metadata ?? {};
  switch (log.action) {
    case "user_deleted":
    case "club_deleted":
      return String(m.name ?? "");
    case "trash_restored":
    case "trash_purged":
      return String(m.label ?? "");
    case "errors_resolved":
    case "errors_cleared":
      return `${formatNumber(Number(m.count ?? 0))} مورد`;
    case "storage_cleaned":
      return `${formatNumber(Number(m.deleted ?? 0))} فایل`;
    case "trainer_verification":
      return m.decision === "verify" ? "تأیید" : m.decision === "reject" ? `رد${m.note ? `: ${String(m.note)}` : ""}` : "برداشتن نشان";
    case "plan_tier_set":
      return `${String(m.plan ?? "")} ← ${m.tier ? String(m.tier) : "بدون سطح"}`;
    case "weekly_report_sent":
      return `${formatNumber(Number(m.sent ?? 0))} گیرنده`;
    case "account_access_set":
      return `${String(m.name ?? "")}${m.note ? ` · ${String(m.note)}` : ""}`;
    case "subscription_renewed":
      return `${String(m.plan ?? "")}${Number(m.amount) > 0 ? ` · ${formatToman(Number(m.amount))} تومان` : ""}`;
    case "subscription_gifted":
      return `${formatNumber(Number(m.days ?? 0))} روز`;
    case "subscription_set":
      return m.expires_at ? `تا ${formatPersianDate(new Date(String(m.expires_at)))}` : "";
    case "subscriptions_gifted":
      return `${formatNumber(Number(m.days ?? 0))} روز به ${formatNumber(Number(m.count ?? 0))} باشگاه`;
    case "discount_code_saved":
    case "discount_code_deleted":
      return String(m.code ?? "");
    case "data_exported":
      return EXPORT_LABEL[String(m.kind)] ?? String(m.kind ?? "");
    case "broadcast_sent":
      return `${String(m.title ?? "")} · ${formatNumber(Number(m.recipients ?? 0))} نفر`;
    case "broadcast_scheduled":
      return `${String(m.title ?? "")} · برای ${formatNumber(Number(m.recipients ?? 0))} نفر`;
    case "support_replied":
    case "support_status_changed":
      return `تیکت #${toPersianDigits(Number(m.number ?? 0))}`;
    case "page_saved":
    case "page_deleted":
      return String(m.title ?? m.slug ?? "");
    case "content_published":
    case "content_saved":
    case "content_deleted":
      return String(m.title ?? "");
    case "exercise_media_changed":
      return `${String(m.name ?? "")} · ${m.slot === "video" ? "ویدیو" : "عکس"}${m.removed ? " (حذف)" : ""}`;
    default:
      return "";
  }
}

const SETTINGS_GROUP_LABEL: Record<string, string> = {
  maintenance: "حالت تعمیر",
  signup: "ثبت‌نام",
  announcement: "اطلاعیهٔ پنل",
  support: "پشتیبانی",
  features: "مدیریت بخش‌ها",
  points_levels: "سطح‌های امتیاز",
  limits: "محدودیت پیام و فایل",
  sms: "تنظیمات پیامک",
  mail: "تنظیمات ایمیل",
  security: "امنیت ورود",
  billing: "اطلاعات پرداخت",
  templates: "قالب متن اعلان‌ها",
  branding: "برند و ظاهر",
  reports: "گزارش هفتگی",
  tiers: "سطح پلن‌ها",
};

export function AdminActivityPage() {
  const { data } = useQuery({
    queryKey: ["admin", "activity"],
    queryFn: async () => ({
      rows: (await listAdminActivity()).filter((log) =>
        ADMIN_ACTIONS.includes(log.action)
      ),
    }),
  });

  const rows = data?.rows ?? [];

  return (

    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">لاگ فعالیت مدیر</h1>
        <p className="text-sm text-muted-foreground">
          ردیابی تمام اقداماتی که در پنل مدیریت انجام شده است.
        </p>
      </div>

      <Card className="gap-4 py-5">
        <div className="px-6">
          <CardTitle className="text-base">
            {formatNumber(rows.length)} رویداد اخیر
          </CardTitle>
        </div>

        {rows.length === 0 ? (
          <div className="px-6">
            <EmptyState
              icon={History}
              title="هنوز اقدامی ثبت نشده است."
              description="اقدامات شما در پنل مدیریت (تایید پرداخت، مسدودسازی و...) اینجا ثبت می‌شود."
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>اقدام</TableHead>
                <TableHead>باشگاه</TableHead>
                <TableHead>مربوط به</TableHead>
                <TableHead>زمان</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((log) => {
                const settingsGroup =
                  log.action === "settings_updated" ? String(log.metadata?.key ?? "") : "";
                // Library actions have no person as subject: show the entry's name.
                const libraryItem = log.action.startsWith("library_item_")
                  ? String(log.metadata?.name ?? "")
                  : "";
                const managedRecord = log.action === "managed_record_updated"
                  ? [log.subject_first_name, log.subject_last_name, log.metadata?.record_label]
                      .filter(Boolean).join(" · ")
                  : "";
                const migration =
                  log.action === "migration_run"
                    ? `${String(log.metadata?.id ?? "")}${log.metadata?.ok === false ? " (ناموفق)" : ""}`
                    : "";
                const roleOrLock =
                  log.action.startsWith("admin_role_")
                    ? String(log.metadata?.name ?? "")
                    : log.action === "login_unlocked"
                      ? String(log.metadata?.email ?? log.metadata?.ip ?? "")
                      : "";
                const subjectName =
                  (billingDetail(log) || undefined) ??
                  (managedRecord || undefined) ??
                  (roleOrLock || undefined) ??
                  SETTINGS_GROUP_LABEL[settingsGroup] ??
                  (migration ||
                  (libraryItem ||
                  [log.subject_first_name, log.subject_last_name].filter(Boolean).join(" ")));
                return (
                  <TableRow key={log.id}>
                    <TableCell className="font-medium text-foreground">
                      {ACTION_LABEL[log.action] ?? log.action}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {log.club_name ?? "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {subjectName || "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatRelativeTime(new Date(log.created_at))}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
