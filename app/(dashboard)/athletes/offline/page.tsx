"use client";

import { RoleGate } from "@/features/authentication/components/role-gate";
import { useAuthContext } from "@/features/authentication/hooks/use-auth-context";
import { CoachOfflinePanel } from "@/features/athletes/components/coach-offline-panel";
import { isAndroidApp } from "@/lib/native-session";
import { Button } from "@/components/ui/button";

export default function Page() {
  const { data: context } = useAuthContext();
  if (isAndroidApp()) return <RoleGate allow={["trainer"]}>
    <div className="space-y-3">
      <h1 className="text-xl font-bold">شاگردان آفلاین</h1>
      <p className="text-sm text-muted-foreground">نسخهٔ فقط‌خواندنی شاگردان منتخب در پنل وب مربی در دسترس است.</p>
      <Button asChild variant="outline"><a href="https://gymlic-panel.ir/athletes/offline/">باز کردن پنل وب</a></Button>
    </div>
  </RoleGate>;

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
