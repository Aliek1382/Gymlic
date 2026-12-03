"use client";

import { RoleGate } from "@/features/authentication/components/role-gate";
import { useAuthContext } from "@/features/authentication/hooks/use-auth-context";
import { CoachOfflinePanel } from "@/features/athletes/components/coach-offline-panel";

export default function Page() {
  const { data: context } = useAuthContext();

  return <RoleGate allow={["trainer"]}>
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">شاگردان آفلاین</h1>
        <p className="text-sm text-muted-foreground">نسخهٔ فقط‌خواندنی برنامه و سوابق شاگردان منتخب.</p>
      </div>
      {context?.accountType === "trainer" && <CoachOfflinePanel key={context.userId} coachId={context.userId} />}
    </div>
  </RoleGate>;
}
