import { Suspense } from "react";

import { RouteLoading } from "@/components/layout/route-loading";
import { FinancePage } from "@/features/finance/components/finance-page";

export const metadata = { title: "امور مالی | جیم‌لیک" };

export default function Page() {
  return <Suspense fallback={<RouteLoading />}><FinancePage /></Suspense>;
}
