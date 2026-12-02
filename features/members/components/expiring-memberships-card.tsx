"use client";

import Link from "next/link";
import { CalendarClock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { parseIsoDate } from "@/lib/iso-date";
import { formatPersianDate, toPersianDigits } from "@/lib/persian";
import { EmptyState } from "@/features/dashboard/components/shared/empty-state";
import { ErrorState } from "@/features/dashboard/components/shared/error-state";
import { ChartCardSkeleton } from "@/features/dashboard/components/shared/dashboard-skeleton";
import { useClubMembers } from "../hooks/use-club-members";
import { daysUntilExpiry, expiryState } from "../utils/membership-expiry";

const VISIBLE_ROWS = 5;

/**
 * The dashboard's renewal list: upcoming expiries, then recently expired memberships.
 */
export function ExpiringMembershipsCard({ clubId }: { clubId: string }) {
  const members = useClubMembers(clubId);

  if (members.isLoading) return <ChartCardSkeleton />;
  if (members.isError) return <ErrorState message="وضعیت انقضای عضویت‌ها بارگذاری نشد." onRetry={() => void members.refetch()} />;

  const active = (members.data ?? []).filter(member => member.status !== "suspended");
  const expiring = active.filter(member => expiryState(member.expiresAt) === "expiring")
    .sort((a, b) => (a.expiresAt ?? "").localeCompare(b.expiresAt ?? ""));
  const expired = active.filter(member => expiryState(member.expiresAt) === "expired")
    .sort((a, b) => (b.expiresAt ?? "").localeCompare(a.expiresAt ?? ""));
  const atRisk = [...expiring, ...expired];

  return (
    <Card className="gap-4 py-5">
      <div className="space-y-3 px-6">
        <CardTitle className="text-base">پیگیری تمدید عضویت‌ها</CardTitle>
        {atRisk.length > 0 && <div className="flex flex-wrap gap-2">
          {expiring.length > 0 && <Button asChild size="sm" variant="outline" className="min-h-11">
            <Link href="/members?expiry=expiring">{toPersianDigits(expiring.length)} رو به انقضا</Link>
          </Button>}
          {expired.length > 0 && <Button asChild size="sm" variant="outline" className="min-h-11">
            <Link href="/members?expiry=expired">{toPersianDigits(expired.length)} منقضی‌شده</Link>
          </Button>}
        </div>}
      </div>

      <div className="space-y-2 px-6">
        {atRisk.length === 0 ? (
          <EmptyState
            icon={CalendarClock}
            title="عضویتی برای پیگیری تمدید ندارید."
            description="هر عضوی که تاریخ پایان عضویتش نزدیک شود، همین‌جا دیده می‌شود."
          />
        ) : (
          <>
            {atRisk.slice(0, VISIBLE_ROWS).map((member) => {
              const days = daysUntilExpiry(member.expiresAt) ?? 0;
              return (
                <Link
                  key={member.membershipId}
                  href={`/members/profile?id=${member.membershipId}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 hover:bg-muted/50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {member.name}
                    </p>
                    {member.expiresAt && (
                      <p className="text-xs text-muted-foreground">
                        {formatPersianDate(parseIsoDate(member.expiresAt))}
                      </p>
                    )}
                  </div>
                  {days < 0 ? (
                    <Badge variant="destructive">منقضی‌شده</Badge>
                  ) : (
                    <Badge variant="warning">
                      {days === 0 ? "امروز" : `${toPersianDigits(days)} روز`}
                    </Badge>
                  )}
                </Link>
              );
            })}
            {atRisk.length > VISIBLE_ROWS && (
              <p className="text-xs text-muted-foreground">
                و {toPersianDigits(atRisk.length - VISIBLE_ROWS)} عضویت دیگر
              </p>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
