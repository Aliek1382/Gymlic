import { Suspense } from "react";

import { RouteLoading } from "@/components/layout/route-loading";
import { ClubMemberPaymentsPage } from "@/features/member-payments/components/club-member-payments-page";

export const metadata = { title: "پرداخت‌های اعضا | جیم‌لیک" };

export default function Page() {
  return (
    <Suspense fallback={<RouteLoading />}>
      <ClubMemberPaymentsPage />
    </Suspense>
  );
}
