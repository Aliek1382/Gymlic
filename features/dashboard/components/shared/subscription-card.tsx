import { CalendarClock, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatPersianDate, toPersianDigits } from "@/lib/persian";
import { SectionHeader } from "./section-header";
import { EmptyState } from "./empty-state";
import type { FreeClubPlan, SubscriptionInfo } from "../../types/dashboard-types";

const STATUS_LABEL: Record<SubscriptionInfo["status"], string> = {
  active: "فعال",
  expiring: "در حال اتمام",
  grace: "در مهلت",
  expired: "منقضی شده",
};

const STATUS_VARIANT: Record<SubscriptionInfo["status"], "success" | "warning" | "destructive"> = {
  active: "success",
  expiring: "warning",
  grace: "warning",
  expired: "destructive",
};

export function SubscriptionCard({
  subscription,
  freePlan = null,
  showRenewalLink = false,
}: {
  subscription: SubscriptionInfo | null;
  /** The free club plan, when the club is on it (no paid plan running). */
  freePlan?: FreeClubPlan | null;
  showRenewalLink?: boolean;
}) {
  if (freePlan) return <FreePlanCard plan={freePlan} ended={subscription} showRenewalLink={showRenewalLink} />;
  return (
    <Card className="py-5">
      <SectionHeader
        title="وضعیت اشتراک"
        action={
          subscription && (
            <Badge variant={STATUS_VARIANT[subscription.status]}>
              {STATUS_LABEL[subscription.status]}
            </Badge>
          )
        }
      />
      <div className="px-6">
        {!subscription ? (
          <EmptyState
            icon={CalendarClock}
            title="اشتراکی برای این باشگاه ثبت نشده است."
          />
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">پلن فعلی</span>
              <span className="font-medium text-foreground">
                {subscription.planName}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">تاریخ پایان</span>
              <span className="font-medium text-foreground">
                {formatPersianDate(new Date(subscription.expiresAt))}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                روزهای باقی‌مانده
              </span>
              <span className="font-medium text-foreground">
                {toPersianDigits(subscription.remainingDays)} روز
              </span>
            </div>

            {subscription.status !== "active" && (
              <>
                <div className="flex items-center gap-2 rounded-xl bg-warning-muted px-3 py-2 text-xs text-warning">
                  <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
                  {subscription.status === "expired"
                    ? "اشتراک باشگاه منقضی شده است. برای دعوت عضو یا مربی تازه، تمدید کنید."
                    : subscription.status === "grace"
                      ? "اشتراک باشگاه به پایان رسیده و در مهلت تمدید است. پس از این مهلت ظرفیت پلن رایگان اعمال می‌شود."
                      : "اشتراک باشگاه به‌زودی منقضی می‌شود."}
                </div>
                {showRenewalLink && <SubscriptionAction>تمدید اشتراک</SubscriptionAction>}
              </>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

const capText = (n: number | null, unit: string) => (n === null ? `${unit} نامحدود` : `تا ${toPersianDigits(n)} ${unit}`);

function SubscriptionAction({ children }: { children: string }) {
  return <Button asChild size="sm" className="min-h-11">
    <Link href="/finance?tab=subscription">{children}</Link>
  </Button>;
}

/** A club on the free club plan: its caps, and the paid plan that ended, if any. */
function FreePlanCard({ plan, ended, showRenewalLink }: {
  plan: FreeClubPlan;
  ended: SubscriptionInfo | null;
  showRenewalLink: boolean;
}) {
  return (
    <Card className="py-5">
      <SectionHeader title="وضعیت اشتراک" action={<Badge variant="secondary">{plan.name}</Badge>} />
      <div className="space-y-3 px-6">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">پلن فعلی</span>
          <span className="font-medium text-foreground">{plan.name}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">ظرفیت</span>
          <span className="font-medium text-foreground">
            {capText(plan.maxMembers, "عضو")} و {capText(plan.maxTrainers, "مربی")}
          </span>
        </div>
        {ended && (
          <p className="text-xs text-muted-foreground">
            اشتراک «{ended.planName}» در {formatPersianDate(new Date(ended.expiresAt))} تمام شد. اعضا و مربی‌های فعلی
            می‌مانند.
          </p>
        )}
        {showRenewalLink ? <SubscriptionAction>{ended ? "تمدید اشتراک" : "مشاهدهٔ پلن‌ها"}</SubscriptionAction>
          : <p className="text-xs text-muted-foreground">برای عضو یا مربی بیشتر می‌توانید یکی از پلن‌ها را تهیه کنید.</p>}
      </div>
    </Card>
  );
}
