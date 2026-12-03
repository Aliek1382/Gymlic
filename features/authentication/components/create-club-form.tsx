"use client";

import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/get-error-message";
import { CLUB_FIELDS, ClubFields, type ClubField, type ClubValues } from "@/features/club/components/club-profile-fields";
import { usePublicSettings } from "@/features/site-settings";
import { useCreateClub } from "../hooks/use-create-club";

export function CreateClubForm({ skippable, managerName, managerPhone }: {
  skippable?: boolean;
  managerName: string;
  managerPhone: string | null;
}) {
  const router = useRouter();
  const cache = useQueryClient();
  const createClub = useCreateClub();
  const { club_registration: policy } = usePublicSettings();
  const [values, setValues] = useState<ClubValues>({ manager_name: managerName, manager_phone: managerPhone });
  const [accepted, setAccepted] = useState(false);
  const required = ["name", ...(policy.ready ? policy.required : [])];
  const visible = CLUB_FIELDS.map(([field]) => field).filter((field) => required.includes(field));
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const selected: ClubValues = {};
    for (const field of visible) selected[field] = values[field];
    try {
      await createClub.mutateAsync({ ...selected, accept_terms: accepted });
      toast.success("باشگاه با موفقیت ساخته شد.");
      router.push("/dashboard");
      router.refresh();
    } catch (error) {
      void cache.invalidateQueries({ queryKey: ["site-settings", "public"] });
      toast.error(getErrorMessage(error, "ساخت باشگاه با خطا مواجه شد."));
    }
  };

  return <form onSubmit={(event) => void save(event)} className="space-y-5">
    <ClubFields values={values} visible={visible} required={required}
      onChange={(field: ClubField, value) => setValues((old) => ({ ...old, [field]: value }))} />
    {policy.legal_pages_available && (
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={accepted} required={policy.require_terms}
          onChange={(event) => setAccepted(event.target.checked)} />
        <span><Link href="/page?slug=terms" target="_blank" className="underline">قوانین استفاده</Link> و{" "}
          <Link href="/page?slug=privacy" target="_blank" className="underline">حریم خصوصی</Link> را می‌پذیرم.</span>
      </label>
    )}
    <Button type="submit" size="lg" className="w-full" disabled={createClub.isPending}>
      {createClub.isPending && <Loader2 className="animate-spin" />} ساخت باشگاه
    </Button>
    {skippable && <button type="button" onClick={() => router.push("/dashboard")}
      className="w-full text-center text-sm text-muted-foreground">فعلاً رد شو</button>}
  </form>;
}
