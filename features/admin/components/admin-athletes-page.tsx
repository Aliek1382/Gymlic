"use client";

import { useState } from "react";
import { UsersRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProgressPhotos } from "@/features/progress/components/progress-photos";
import { useAdminCan, useIsSuperAdmin } from "../hooks/use-admin-access";
import { AdminRecordsDialog, ATHLETE_RECORD_PERMISSIONS } from "./admin-records-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatAge, formatNumber } from "@/lib/persian";
import { useQuery } from "@tanstack/react-query";

import { listAdminProfiles } from "../services/admin-service";
import { EmptyState } from "@/features/dashboard/components/shared/empty-state";
import { SuspendToggle } from "@/features/admin/components/suspend-toggle";

export function AdminAthletesPage() {
  const isSuper = useIsSuperAdmin();
  const can = useAdminCan();
  const canManageRecords = ATHLETE_RECORD_PERMISSIONS.some((permission) => can(permission));
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(null);
  const [records, setRecords] = useState<{ id: string; name: string } | null>(null);
  const [search, setSearch] = useState("");
  const { data, isPending, isError } = useQuery({
    queryKey: ["admin", "athletes"],
    queryFn: async () => ({ rows: await listAdminProfiles("athlete") }),
  });

  const rows = data?.rows ?? [];
  const term = search.trim().toLocaleLowerCase("fa");
  const visible = term ? rows.filter((athlete) =>
    [`${athlete.first_name ?? ""} ${athlete.last_name ?? ""}`, athlete.phone, athlete.trainer_name]
      .some((value) => value?.toLocaleLowerCase("fa").includes(term))) : rows;

  return (

    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">ورزشکاران</h1>
        <p className="text-sm text-muted-foreground">
          همه ورزشکاران ثبت‌نام‌شده در پلتفرم و مربی هرکدام.
        </p>
      </div>

      <Card className="gap-4 py-5">
        <div className="px-6">
          <CardTitle className="text-base">
            لیست ورزشکاران ({formatNumber(rows.length)})
          </CardTitle>
          {rows.length > 0 && (
            <Input className="mt-3 max-w-md" aria-label="جست‌وجوی ورزشکار" placeholder="نام ورزشکار، مربی یا شمارهٔ تماس…"
              value={search} onChange={(event) => setSearch(event.target.value)} />
          )}
        </div>

        {isPending ? (
          <p role="status" className="px-6 text-sm text-muted-foreground">در حال دریافت ورزشکاران…</p>
        ) : isError ? (
          <p role="alert" className="px-6 text-sm text-destructive">دریافت فهرست ورزشکاران ناموفق بود.</p>
        ) : visible.length === 0 ? (
          <div className="px-6">
            <EmptyState
              icon={UsersRound}
              title={term ? "ورزشکاری با این مشخصات پیدا نشد." : "هنوز ورزشکاری ثبت نشده است."}
              description={term ? "نام یا شمارهٔ دیگری را جست‌وجو کنید." : "با ثبت‌نام اولین ورزشکار، اطلاعاتش اینجا نمایش داده می‌شود."}
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ورزشکار</TableHead>
                <TableHead>تماس</TableHead>
                <TableHead>سن</TableHead>
                <TableHead>مربی</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((athlete) => {
                const name =
                  [athlete.first_name, athlete.last_name].filter(Boolean).join(" ") ||
                  "بدون نام";
                const age = formatAge(athlete.birth_date);

                return (
                  <TableRow key={athlete.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className="size-8">
                          {athlete.avatar_url && (
                            <AvatarImage src={athlete.avatar_url} alt={name} />
                          )}
                          <AvatarFallback className="text-xs">
                            {name.slice(0, 2)}
                          </AvatarFallback>
                        </Avatar>
                        <p className="font-medium text-foreground">{name}</p>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground" dir="ltr">
                      {athlete.phone ?? "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {age ?? "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {athlete.trainer_name || "—"}
                    </TableCell>
                    <TableCell>
                      {athlete.is_suspended ? (
                        <Badge variant="destructive">مسدود</Badge>
                      ) : (
                        <Badge variant="success">فعال</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-2">
                        {isSuper && <Button variant="outline" size="sm" onClick={() => setSelected({ id: athlete.id, name })}>عکس‌های پیشرفت</Button>}
                        {canManageRecords && <Button variant="outline" size="sm" onClick={() => setRecords({ id: athlete.id, name })}>مدیریت داده‌ها</Button>}
                        <SuspendToggle userId={athlete.id} isSuspended={athlete.is_suspended} />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
      <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader><DialogTitle>عکس‌های پیشرفت {selected?.name}</DialogTitle></DialogHeader>
          {selected && <ProgressPhotos athleteId={selected.id} canEdit admin />}
        </DialogContent>
      </Dialog>
      {records && canManageRecords && (
        <AdminRecordsDialog scope="athletes" id={records.id} name={records.name} onClose={() => setRecords(null)} />
      )}
    </div>
  );
}
