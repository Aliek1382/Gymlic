"use client";

import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toPersianDigits } from "@/lib/persian";
import { useClubProfile } from "../hooks/use-club-profile";
import { ClubLogoUpload } from "./club-logo-upload";
import { ClubDetailsEditor } from "./club-details-editor";

export function ClubProfileForm({ clubId }: { clubId: string }) {
  const club = useClubProfile(clubId);
  if (club.isLoading) return <Skeleton className="h-96 w-full rounded-2xl" />;
  if (club.isError || !club.data) {
    return <Card className="border-destructive/30 py-5">
      <p className="px-6 text-sm text-destructive">دریافت اطلاعات باشگاه ممکن نشد.</p>
    </Card>;
  }
  return <Card className="gap-5 p-6">
    <div>
      <CardTitle className="text-base">اطلاعات باشگاه</CardTitle>
      {club.data.memberCapacity != null && <p className="mt-1 text-sm text-muted-foreground">
        سقف اعضای پلن فعلی شما {toPersianDigits(club.data.memberCapacity)} نفر است.
      </p>}
    </div>
    <ClubLogoUpload clubId={clubId} logoUrl={club.data.logoUrl} clubName={club.data.name} />
    <ClubDetailsEditor clubId={clubId} />
  </Card>;
}
