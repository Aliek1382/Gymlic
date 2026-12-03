"use client";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { formatPersianDate } from "@/lib/persian";
import { CLUB_FIELDS, ClubFields, LEGACY_CLUB_FIELDS, type ClubValues } from "./club-profile-fields";

type Profile = { ready: boolean; values: ClubValues; terms_accepted_at: string | null };

export function ClubDetailsEditor({ clubId, admin = false, editable = true }: {
  clubId: string; admin?: boolean; editable?: boolean;
}) {
  const base = `${admin ? "/admin" : ""}/clubs/${clubId}`;
  const profile = useQuery({
    queryKey: ["club-profile-details", admin, clubId],
    queryFn: () => api.get<Profile>(`${base}/profile`),
    meta: { persist: false },
  });
  if (profile.isPending) return <p role="status" className="text-sm">در حال دریافت پروفایل…</p>;
  if (profile.isError) return <p role="alert" className="text-sm">دریافت پروفایل ممکن نشد.{" "}
    <Button variant="link" onClick={() => void profile.refetch()}>تلاش دوباره</Button></p>;
  return <DetailsForm key={JSON.stringify(profile.data.values)} data={profile.data} admin={admin}
    clubId={clubId} editable={editable} path={admin ? `${base}/profile` : base} />;
}

function DetailsForm({ data, clubId, admin, editable, path }: {
  data: Profile; clubId: string; admin: boolean; editable: boolean; path: string;
}) {
  const cache = useQueryClient();
  const [values, setValues] = useState(data.values);
  const [saving, setSaving] = useState(false);
  const visible = data.ready ? CLUB_FIELDS.map(([field]) => field) : LEGACY_CLUB_FIELDS;
  const changed = visible.filter((field) => (values[field] ?? "") !== (data.values[field] ?? ""));
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editable || saving || !changed.length) return;
    setSaving(true);
    try {
      await api.patch(path, Object.fromEntries(changed.map((field) => [field, values[field]])));
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["club-profile-details", admin, clubId] }),
        cache.invalidateQueries({ queryKey: ["admin", "club", clubId] }),
        cache.invalidateQueries({ queryKey: ["club"] }),
        cache.invalidateQueries({ queryKey: ["dashboard"] }),
        cache.invalidateQueries({ queryKey: ["auth", "context"] }),
      ]);
      toast.success("اطلاعات باشگاه ذخیره شد.");
    } catch (error) {
      toast.error(getErrorMessage(error, "ذخیرهٔ اطلاعات باشگاه ممکن نشد."));
    } finally {
      setSaving(false);
    }
  };
  return <form className="space-y-4" onSubmit={(event) => void save(event)}>
    <ClubFields values={values} visible={visible} required={["name"]} readOnly={!editable}
      onChange={(field, value) => setValues((previous) => ({ ...previous, [field]: value }))} />
    {admin && data.ready && <p className="text-sm text-muted-foreground">
      {data.terms_accepted_at
        ? `پذیرش قوانین در ${formatPersianDate(new Date(data.terms_accepted_at.replace(" ", "T")))} ثبت شده است.`
        : "سابقه‌ای از پذیرش قوانین برای این باشگاه ثبت نشده است."}
    </p>}
    {editable && <Button type="submit" disabled={saving || !changed.length}>ذخیرهٔ اطلاعات باشگاه</Button>}
  </form>;
}
