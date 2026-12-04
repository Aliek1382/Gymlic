"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { downloadCsv } from "@/lib/download-csv";
import { Button } from "@/components/ui/button";
import { Search, Users } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toPersianDigits } from "@/lib/persian";
import { EmptyState } from "@/features/dashboard/components/shared/empty-state";
import { ErrorState } from "@/features/dashboard/components/shared/error-state";
import { TableCardSkeleton } from "@/features/dashboard/components/shared/dashboard-skeleton";
import type { MembershipStatus } from "@/types/database.types";
import { useMembershipPlans } from "@/features/club";
import {
  ALL_FILTER_VALUE,
  EXPIRY_FILTER_LABEL,
  MEMBER_SORT_LABEL,
  MEMBER_STATUS_LABEL,
  MEMBER_STATUS_VALUES,
  type ExpiryFilter,
  type MemberSortOrder,
} from "../constants/members";
import { expiryState } from "../utils/membership-expiry";
import { useClubCapacity } from "../hooks/use-club-capacity";
import { useClubMembers } from "../hooks/use-club-members";
import { useClubTrainers } from "../hooks/use-club-trainers";
import { usePendingMemberInvites } from "../hooks/use-pending-member-invites";
import { AddMemberDialog } from "./add-member-dialog";
import { ExpiryAlert } from "./expiry-alert";
import { MemberTable } from "./member-table";
import { PendingInvitesCard } from "./pending-invites-card";

function SummaryChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

export function MemberManagement({
  clubId,
  openAddOnMount = false,
}: {
  clubId: string;
  /** The dashboard's "افزودن عضو جدید" quick action lands here as ?new=1. */
  openAddOnMount?: boolean;
}) {
  const searchParams = useSearchParams();
  const members = useClubMembers(clubId);
  const invites = usePendingMemberInvites(clubId);
  const trainers = useClubTrainers(clubId);
  const capacity = useClubCapacity(clubId);
  const plans = useMembershipPlans(clubId);

  const [addOpen, setAddOpen] = useState(openAddOnMount);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>(ALL_FILTER_VALUE);
  const [planFilter, setPlanFilter] = useState<string>(ALL_FILTER_VALUE);
  const expiryParam = searchParams.get("expiry");
  const expiryFilter: ExpiryFilter = expiryParam === "expiring" || expiryParam === "expired" || expiryParam === "no-date"
    ? expiryParam
    : "all";
  const [sortOrder, setSortOrder] = useState<MemberSortOrder>("newest");

  // Drop ?new=1 once it has done its job, so a refresh doesn't reopen the
  // dialog the owner just closed.
  useEffect(() => {
    if (!openAddOnMount) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("new");
    window.history.replaceState(null, "", url);
  }, [openAddOnMount]);

  function setExpiryFilter(value: ExpiryFilter) {
    const url = new URL(window.location.href);
    if (value === "all") url.searchParams.delete("expiry");
    else url.searchParams.set("expiry", value);
    window.history.replaceState(null, "", url);
  }

  const rows = useMemo(() => members.data ?? [], [members.data]);
  const inviteRows = useMemo(() => invites.data ?? [], [invites.data]);

  const trainerNameById = useMemo(
    () => new Map((trainers.data ?? []).map((t) => [t.id, t.name])),
    [trainers.data]
  );

  const counts = useMemo(() => {
    const byStatus: Record<MembershipStatus, number> = {
      active: 0,
      pending: 0,
      suspended: 0,
    };
    let expiring = 0;
    let expired = 0;
    for (const member of rows) {
      byStatus[member.status] += 1;
      // A suspended membership is already off the floor; its end date is
      // not what the club needs to chase.
      if (member.status === "suspended") continue;
      const state = expiryState(member.expiresAt);
      if (state === "expiring") expiring += 1;
      if (state === "expired") expired += 1;
    }
    return { byStatus, expiring, expired };
  }, [rows]);

  const filteredMembers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = rows.filter((member) => {
      const matchesQuery =
        !query ||
        member.name.toLowerCase().includes(query) ||
        (member.phone ?? "").includes(query);
      const matchesStatus =
        statusFilter === ALL_FILTER_VALUE || member.status === statusFilter;
      const matchesPlan =
        planFilter === ALL_FILTER_VALUE || member.planId === planFilter;
      const state = expiryState(member.expiresAt);
      const matchesExpiry =
        expiryFilter === "all" ||
        (expiryFilter === "no-date" && state === "none") ||
        (member.status !== "suspended" && expiryFilter === state);
      return matchesQuery && matchesStatus && matchesPlan && matchesExpiry;
    });

    return [...list].sort((a, b) => {
      if (sortOrder === "name") return a.name.localeCompare(b.name, "fa");
      return sortOrder === "newest"
        ? b.joinedAt.localeCompare(a.joinedAt)
        : a.joinedAt.localeCompare(b.joinedAt);
    });
  }, [rows, search, statusFilter, planFilter, expiryFilter, sortOrder]);

  const filteredInvites = useMemo(() => {
    const query = search.trim().toLowerCase();
    return inviteRows.filter((invite) => {
      const matchesQuery =
        !query ||
        invite.name.toLowerCase().includes(query) ||
        (invite.phone ?? "").includes(query);
      const matchesPlan =
        planFilter === ALL_FILTER_VALUE || invite.planId === planFilter;
      // A pending invite has no membership row yet, so it only belongs in
      // the list under "همه" or the "در انتظار" status filter.
      const matchesStatus =
        statusFilter === ALL_FILTER_VALUE || statusFilter === "pending";
      // An invite has no membership yet, so no end date to filter on.
      const matchesExpiry = expiryFilter === "all";
      return matchesQuery && matchesPlan && matchesStatus && matchesExpiry;
    });
  }, [inviteRows, search, planFilter, statusFilter, expiryFilter]);

  const capacityLabel = capacity.data
    ? capacity.data.capacity === null
      ? `${toPersianDigits(capacity.data.activeMembers)} (بدون سقف)`
      : `${toPersianDigits(capacity.data.activeMembers)} از ${toPersianDigits(
          capacity.data.capacity
        )}`
    : "—";

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <SummaryChip label="ظرفیت پلن" value={capacityLabel} />
          <SummaryChip
            label="فعال"
            value={toPersianDigits(counts.byStatus.active)}
          />
          <SummaryChip
            label="در انتظار"
            value={toPersianDigits(counts.byStatus.pending + inviteRows.length)}
          />
          <SummaryChip
            label="رو به انقضا"
            value={toPersianDigits(counts.expiring)}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {filteredMembers.length > 0 && <Button type="button" variant="outline" onClick={() =>
            downloadCsv("gymlic-members.csv", [
              ["نام عضو", "تلفن", "طرح عضویت", "وضعیت", "تاریخ عضویت (میلادی)", "پایان عضویت (میلادی)"],
              ...filteredMembers.map(member => [member.name, member.phone ? `'${member.phone}` : "", member.planName,
                MEMBER_STATUS_LABEL[member.status], member.joinedAt.slice(0, 10), member.expiresAt]),
            ])}>خروجی اعضای فیلترشده</Button>}
          <AddMemberDialog clubId={clubId} open={addOpen} onOpenChange={setAddOpen} />
        </div>
      </div>

      <ExpiryAlert
        expiringCount={counts.expiring}
        expiredCount={counts.expired}
        onFilter={setExpiryFilter}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی نام یا شماره موبایل عضو..."
            className="pr-10"
          />
        </div>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="lg:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_FILTER_VALUE}>همه وضعیت‌ها</SelectItem>
            {MEMBER_STATUS_VALUES.map((status) => (
              <SelectItem key={status} value={status}>
                {MEMBER_STATUS_LABEL[status]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={planFilter} onValueChange={setPlanFilter}>
          <SelectTrigger className="lg:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_FILTER_VALUE}>همه طرح‌ها</SelectItem>
            {(plans.data ?? []).map((plan) => (
              <SelectItem key={plan.id} value={plan.id}>
                {plan.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={expiryFilter}
          onValueChange={(value) => setExpiryFilter(value as ExpiryFilter)}
        >
          <SelectTrigger className="lg:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(EXPIRY_FILTER_LABEL) as ExpiryFilter[]).map((value) => (
              <SelectItem key={value} value={value}>
                {EXPIRY_FILTER_LABEL[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={sortOrder}
          onValueChange={(value) => setSortOrder(value as MemberSortOrder)}
        >
          <SelectTrigger className="lg:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(MEMBER_SORT_LABEL) as MemberSortOrder[]).map((value) => (
              <SelectItem key={value} value={value}>
                {MEMBER_SORT_LABEL[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {members.isError && (
        <ErrorState message="دریافت لیست اعضا با خطا مواجه شد. صفحه را دوباره بارگذاری کنید." />
      )}

      {members.isLoading || invites.isLoading ? (
        <TableCardSkeleton />
      ) : rows.length === 0 && inviteRows.length === 0 ? (
        <Card className="py-5">
          <EmptyState
            icon={Users}
            title="هنوز عضوی ثبت نشده است."
            description="با دکمه «افزودن عضو جدید» اولین عضو باشگاه خود را دعوت کنید."
            actionLabel="افزودن عضو جدید"
            onAction={() => setAddOpen(true)}
          />
        </Card>
      ) : filteredMembers.length === 0 && filteredInvites.length === 0 ? (
        <Card className="py-5">
          <EmptyState
            icon={Search}
            title="نتیجه‌ای پیدا نشد."
            description="عضوی با این جستجو و فیلترها پیدا نشد."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredInvites.length > 0 && (
            <PendingInvitesCard
              invites={filteredInvites}
              trainerNameById={trainerNameById}
            />
          )}
          {filteredMembers.length > 0 && (
            <MemberTable clubId={clubId} members={filteredMembers} />
          )}
        </div>
      )}
    </div>
  );
}
