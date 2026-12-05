"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { CalendarCheck2, ClipboardList, CreditCard, Receipt, Settings, UserCog, UserPlus, Users, Wallet } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { AuthContext } from "@/features/authentication/services/auth-context-service";
import { featureForPath, useFeatureCheck } from "@/features/site-settings";
import type { QuickAction } from "../../types/dashboard-types";
import { DashboardSkeleton } from "../shared/dashboard-skeleton";
import { QuickActions } from "../shared/quick-actions";

const ClubSummary = dynamic(
  () => import("./club-dashboard").then(module => module.ClubDashboard),
  { ssr: false, loading: () => <DashboardSkeleton /> },
);

const DAILY_ACTIONS: QuickAction[] = [
  { label: "کلاس‌های امروز و حضور و غیاب", href: "/classes", icon: CalendarCheck2 },
  { label: "اعضا و عضویت‌ها", href: "/members", icon: Users },
  { label: "دعوت عضو جدید", href: "/members?new=1", icon: UserPlus },
  { label: "بررسی پرداخت اعضا", href: "/member-payments", icon: Receipt },
];

const MANAGER_ACTIONS: QuickAction[] = [
  { label: "مربیان و کارکنان پذیرش", href: "/trainers", icon: UserCog },
  { label: "امور مالی و گزارش‌ها", href: "/finance", icon: Wallet },
  { label: "اشتراک جیم‌لیک", href: "/finance?tab=subscription", icon: CreditCard },
  { label: "تنظیمات باشگاه", href: "/settings", icon: Settings },
];

export function ClubAndroidDashboard({ name, membership }: {
  name: string;
  membership: NonNullable<AuthContext["activeMembership"]>;
}) {
  const [showReport, setShowReport] = useState(false);
  const isEnabled = useFeatureCheck();
  const owner = membership.role === "owner";
  const actions = (owner ? [...DAILY_ACTIONS, ...MANAGER_ACTIONS] : DAILY_ACTIONS)
    .filter(action => isEnabled(featureForPath(action.href)));

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="break-words text-2xl font-bold">{membership.clubName}</h1>
        <p className="text-sm text-muted-foreground">
          {name}، {owner ? "مدیر باشگاه" : "مسئول پذیرش"}
        </p>
      </div>

      <QuickActions actions={actions} prefetch={false} />

      {owner && <>
        <Button type="button" variant="outline" className="w-full sm:w-auto"
          aria-expanded={showReport} aria-controls="club-activity"
          onClick={() => setShowReport(open => !open)}>
          <ClipboardList />
          {showReport ? "بستن گزارش عملکرد" : "دیدن گزارش عملکرد باشگاه"}
        </Button>
        <section id="club-activity" aria-label="گزارش عملکرد باشگاه">
          {showReport && <ClubSummary ownerName={name} clubId={membership.clubId} summaryOnly />}
        </section>
      </>}
    </div>
  );
}
