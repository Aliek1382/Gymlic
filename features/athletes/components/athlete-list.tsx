"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Clock, Copy, Flame, Search, Users } from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InviteShareButtons } from "@/components/ui/invite-share-buttons";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatPersianDate, toPersianDigits } from "@/lib/persian";
import { athleteInviteUrl } from "@/lib/invite-share";
import { EmptyState } from "@/features/dashboard/components/shared/empty-state";
import { TableCardSkeleton } from "@/features/dashboard/components/shared/dashboard-skeleton";
import { ATHLETE_SORT_LABEL, type AthleteSortOrder } from "../constants/athletes";
import { useAthletes } from "../hooks/use-athletes";
import { useAthleteStreaks } from "../hooks/use-athlete-streaks";
import { usePendingAthleteInvites } from "../hooks/use-pending-athlete-invites";
import { useRemoveAthlete } from "../hooks/use-remove-athlete";
import { useRevokeAthleteInvite } from "../hooks/use-revoke-athlete-invite";
import { STREAK_MIN_SESSIONS } from "../utils/streak";
import { PlanDialog } from "./plan-dialog";
import { RemoveAthleteButton } from "./remove-athlete-button";

const inviteExpiryDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  timeZone: "Asia/Tehran", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function StreakBadge({ weeks }: { weeks: number }) {
  if (weeks <= 0) return null;

  return (
    <span
      title={`${weeks} هفته پیاپی، حداقل ${STREAK_MIN_SESSIONS} جلسه در هفته`}
      className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
    >
      <Flame className="size-3" />
      {toPersianDigits(weeks)} هفته پیاپی
    </span>
  );
}

function compareByCount(
  order: AthleteSortOrder,
  a: { workoutPlanCount: number; nutritionPlanCount: number },
  b: { workoutPlanCount: number; nutritionPlanCount: number }
): number | null {
  switch (order) {
    case "most-workout":
      return b.workoutPlanCount - a.workoutPlanCount;
    case "fewest-workout":
      return a.workoutPlanCount - b.workoutPlanCount;
    case "most-nutrition":
      return b.nutritionPlanCount - a.nutritionPlanCount;
    case "fewest-nutrition":
      return a.nutritionPlanCount - b.nutritionPlanCount;
    default:
      return null;
  }
}

export function AthleteList() {
  const athletes = useAthletes();
  const streaks = useAthleteStreaks(
    (athletes.data ?? []).map((athlete) => athlete.id)
  );
  const streakByAthlete = new Map(
    (streaks.data ?? []).map((entry) => [entry.athleteId, entry.streakWeeks])
  );
  const pendingInvites = usePendingAthleteInvites();
  const removeAthlete = useRemoveAthlete();
  const revokeInvite = useRevokeAthleteInvite();
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<AthleteSortOrder>("newest");
  // Read only after mount so the server-rendered markup (which has no
  // `window`) matches the client's first render.
  const [canShare, setCanShare] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setCanShare(true), []);

  const hasAthletes = (athletes.data?.length ?? 0) > 0;
  const hasPendingInvites = (pendingInvites.data?.length ?? 0) > 0;
  useEffect(() => {
    if (!hasPendingInvites) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [hasPendingInvites]);

  const filteredPendingInvites = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = (pendingInvites.data ?? []).filter((invite) =>
      invite.name.toLowerCase().includes(query)
    );
    return list.sort((a, b) => {
      const byCount = compareByCount(sortOrder, a, b);
      if (byCount !== null) return byCount;
      return sortOrder === "newest"
        ? b.createdAt.localeCompare(a.createdAt)
        : a.createdAt.localeCompare(b.createdAt);
    });
  }, [pendingInvites.data, search, sortOrder]);

  const filteredAthletes = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = (athletes.data ?? []).filter((athlete) =>
      athlete.name.toLowerCase().includes(query)
    );
    return list.sort((a, b) => {
      const byCount = compareByCount(sortOrder, a, b);
      if (byCount !== null) return byCount;
      return sortOrder === "newest"
        ? b.joinedAt.localeCompare(a.joinedAt)
        : a.joinedAt.localeCompare(b.joinedAt);
    });
  }, [athletes.data, search, sortOrder]);

  if (athletes.isLoading || pendingInvites.isLoading) {
    return <TableCardSkeleton />;
  }

  if (athletes.isError && !athletes.data) {
    return <Card className="space-y-2 p-4">
      <p className="text-sm text-muted-foreground">دریافت فهرست ورزشکاران انجام نشد. اتصال اینترنت را بررسی کنید.</p>
      <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => {
        void athletes.refetch();
      }}>تلاش دوباره</Button>
    </Card>;
  }

  if (!hasAthletes && !hasPendingInvites) {
    return (
      <Card className="py-5">
        <EmptyState
          icon={Users}
          title="هنوز ورزشکاری ثبت نشده است."
          description="با دکمه «افزودن ورزشکار جدید» اولین ورزشکار خود را ثبت کنید."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی نام و نام خانوادگی ورزشکار..."
            className="pr-10"
          />
        </div>
        <Select
          value={sortOrder}
          onValueChange={(value) => setSortOrder(value as AthleteSortOrder)}
        >
          <SelectTrigger className="sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(ATHLETE_SORT_LABEL) as AthleteSortOrder[]).map((value) => (
              <SelectItem key={value} value={value}>
                {ATHLETE_SORT_LABEL[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {athletes.isError && (
        <Card className="border-destructive/30 py-5">
          <p className="px-6 text-sm text-destructive">
            دریافت لیست ورزشکاران با خطا مواجه شد. صفحه را دوباره بارگذاری کنید.
          </p>
        </Card>
      )}

      {search.trim() &&
        filteredPendingInvites.length === 0 &&
        filteredAthletes.length === 0 && (
          <Card className="py-5">
            <EmptyState
              icon={Search}
              title="نتیجه‌ای پیدا نشد."
              description="ورزشکاری با این نام و نام خانوادگی پیدا نشد."
            />
          </Card>
        )}

      {filteredPendingInvites.length > 0 && (
        <Card className="gap-4 py-5">
          <div className="px-6">
            <CardTitle className="text-base">دعوت‌های پذیرفته‌نشده</CardTitle>
          </div>
          <div className="space-y-2 px-6">
            {filteredPendingInvites.map((invite) => {
              const expiry = new Date(invite.expiresAtEpoch ? invite.expiresAtEpoch * 1000 : invite.expiresAt);
              const hasExpiry = Number.isFinite(expiry.getTime());
              const remaining = now !== null && hasExpiry ? expiry.getTime() - now : null;
              const expired = remaining !== null && remaining <= 0;
              const dueSoon = remaining !== null && remaining > 0 && remaining <= 86_400_000;
              return (
                <div
                  key={invite.id}
                  className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3">
                    <Avatar className="size-9">
                      <AvatarFallback className="text-xs">
                        {invite.name.slice(0, 2)}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {invite.name}
                      </p>
                      {hasExpiry && <p className="text-xs text-muted-foreground">
                        پایان اعتبار · <time dateTime={expiry.toISOString()}>{inviteExpiryDate.format(expiry)}</time>
                      </p>}
                      <p className="text-xs text-muted-foreground">
                        {invite.heightCm
                          ? `قد: ${toPersianDigits(invite.heightCm)} سانتی‌متر`
                          : ""}
                        {invite.heightCm && invite.weightKg ? " · " : ""}
                        {invite.weightKg
                          ? `وزن: ${toPersianDigits(invite.weightKg)} کیلوگرم`
                          : ""}
                      </p>
                      {(invite.workoutPlanCount > 0 || invite.nutritionPlanCount > 0) && (
                        <p className="text-xs text-muted-foreground">
                          {toPersianDigits(invite.workoutPlanCount)} برنامه تمرینی ·{" "}
                          {toPersianDigits(invite.nutritionPlanCount)} برنامه غذایی
                        </p>
                      )}
                      {invite.phone && (
                        <p className="text-xs text-muted-foreground" dir="ltr">
                          {invite.phone}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={expired ? "destructive" : dueSoon ? "warning" : "secondary"}>
                      <Clock className="size-3" />
                      {expired ? "منقضی‌شده" : dueSoon ? "کمتر از یک روز تا انقضا" : "در انتظار پذیرش"}
                    </Badge>
                    {!expired && <>
                      <PlanDialog
                        kind="workout"
                        target={{ invitationId: invite.id }}
                        athleteName={invite.name}
                      />
                      <PlanDialog
                        kind="nutrition"
                        target={{ invitationId: invite.id }}
                        athleteName={invite.name}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(athleteInviteUrl(invite.code));
                            toast.success("لینک دعوت کپی شد.");
                          } catch {
                            toast.error("کپی انجام نشد. از دکمه‌های اشتراک‌گذاری استفاده کنید.");
                          }
                        }}
                      >
                        <Copy />
                        کپی لینک
                      </Button>
                      {canShare && (
                        <InviteShareButtons
                          link={athleteInviteUrl(invite.code)}
                          phone={invite.phone}
                        />
                      )}
                    </>}
                    <RemoveAthleteButton
                      athleteName={invite.name}
                      description="این دعوت لغو می‌شود و لینک آن دیگر کار نخواهد کرد."
                      onConfirm={() => revokeInvite.mutateAsync(invite.id)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {filteredAthletes.length > 0 && (
        <Card className="gap-4 py-5">
          <div className="px-6">
            <CardTitle className="text-base">ورزشکاران من</CardTitle>
          </div>
          <div className="space-y-2 px-6">
            {filteredAthletes.map((athlete) => (
              <div
                key={athlete.id}
                className="flex flex-col gap-3 rounded-xl border border-border p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <Link
                  href={`/athletes/profile?id=${athlete.id}`}
                  className="group flex min-w-0 items-center gap-3 rounded-lg -m-1 p-1 transition-colors hover:bg-muted/50"
                >
                  <Avatar className="size-9">
                    <AvatarFallback className="text-xs">
                      {athlete.name.slice(0, 2)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-medium text-foreground group-hover:text-primary">
                        {athlete.name}
                      </p>
                      <StreakBadge weeks={streakByAthlete.get(athlete.id) ?? 0} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      عضویت از {formatPersianDate(new Date(athlete.joinedAt))} ·{" "}
                      {toPersianDigits(athlete.workoutPlanCount)} برنامه تمرینی ·{" "}
                      {toPersianDigits(athlete.nutritionPlanCount)} برنامه غذایی
                    </p>
                  </div>
                  <ChevronLeft className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                  <PlanDialog
                    kind="workout"
                    target={{ athleteId: athlete.id }}
                    athleteName={athlete.name}
                  />
                  <PlanDialog
                    kind="nutrition"
                    target={{ athleteId: athlete.id }}
                    athleteName={athlete.name}
                  />
                  <RemoveAthleteButton
                    athleteName={athlete.name}
                    description="این ورزشکار از لیست شما حذف می‌شود. برنامه‌های قبلی او حذف نخواهند شد."
                    onConfirm={() => removeAthlete.mutateAsync(athlete.id)}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
