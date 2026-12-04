"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAuthContext } from "@/features/authentication/hooks/use-auth-context";
import { api, type ListResponse } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { parseIsoDate } from "@/lib/iso-date";
import { formatNumber, formatPersianDate, toPersianDigits } from "@/lib/persian";
import { useBrowserOnline } from "@/lib/use-browser-online";
import { isViewAsTab } from "@/lib/view-as";

type BookableClass = {
  id: string; title: string; class_date: string; starts_at: string; capacity: number; booked: number;
  reserved: boolean; started: boolean; cancelled: boolean; eligible: boolean;
};

export function MemberClassesPage() {
  const { data: auth } = useAuthContext();
  const club = auth?.activeMembership;
  const requestedClub = useSearchParams().get("club");
  const clubId = requestedClub || club?.clubId;
  const online = useBrowserOnline();
  const client = useQueryClient();
  const key = ["member-bookable-classes", clubId];
  const list = useQuery({
    queryKey: key,
    queryFn: () => api.get<ListResponse<BookableClass>>(`/clubs/${encodeURIComponent(clubId ?? "")}/bookable-classes`),
    enabled: !!clubId && club?.role === "athlete" && online,
    meta: { persist: false },
    retry: false,
  });
  const booking = useMutation({
    mutationFn: (item: BookableClass) => {
      const path = `/clubs/${encodeURIComponent(clubId ?? "")}/classes/${item.id}/booking`;
      return item.reserved ? api.delete(path) : api.put(path);
    },
    onSuccess: (_, item) => toast.success(item.reserved ? "رزرو لغو شد." : "کلاس رزرو شد."),
    onError: (error) => toast.error(getErrorMessage(error, "رزرو به‌روز نشد.")),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });

  return <div className="space-y-4">
    <h1 className="text-xl font-bold">رزرو کلاس‌های باشگاه</h1>
    {!club || club.role !== "athlete" ? <Card className="p-4 text-sm">
      <p>برای دیدن کلاس‌ها ابتدا عضو یک باشگاه شوید.</p>
      <Button asChild variant="outline" className="mt-3"><Link href="/membership">عضویت من</Link></Button>
    </Card> : !online ? <p role="status" className="text-sm">برای مشاهده و رزرو کلاس‌ها به اینترنت وصل شوید.</p>
      : list.isLoading ? <p role="status" className="text-sm">در حال دریافت کلاس‌ها…</p>
      : list.isError ? <p role="alert" className="text-sm text-destructive">{getErrorMessage(list.error, "فهرست کلاس‌ها دریافت نشد.")}</p>
      : <>
        <p className="text-sm text-muted-foreground">{clubId === club.clubId ? `${club.clubName} · ` : ""}رزرو و لغو تا شروع کلاس</p>
        {list.data?.items.length === 0 && <p className="text-sm">فعلاً کلاس قابل رزروی ثبت نشده است.</p>}
        {list.data?.items.map(item => <Card key={item.id} className="flex flex-row flex-wrap items-center justify-between gap-3 p-4">
          <div className="space-y-1">
            <h2 className="font-semibold">{item.title}</h2>
            <p className="text-sm text-muted-foreground">
              {formatPersianDate(parseIsoDate(item.class_date))} · {toPersianDigits(item.starts_at)}
            </p>
            <p className="text-xs text-muted-foreground">{item.cancelled ? "لغو شده" : item.reserved ? "رزرو شده"
              : !item.eligible ? "عضویت در روز کلاس معتبر نیست"
              : `${formatNumber(Math.max(0, item.capacity - item.booked))} جای خالی`}</p>
          </div>
          {!item.cancelled && !item.started && (item.reserved || item.eligible) &&
            <Button type="button" size="sm" variant={item.reserved ? "outline" : "default"}
              disabled={booking.isPending || isViewAsTab() || (!item.reserved && item.booked >= item.capacity)}
              onClick={() => booking.mutate(item)}>
              {item.reserved ? "لغو رزرو" : item.booked >= item.capacity ? "ظرفیت تکمیل" : "رزرو کلاس"}
            </Button>}
        </Card>)}
      </>}
  </div>;
}
