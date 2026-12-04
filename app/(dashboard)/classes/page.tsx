import { Suspense } from "react";
import { ClassesPanel } from "@/features/classes/classes-panel";
import { RoleGate } from "@/features/authentication/components/role-gate";

export const metadata = { title: "کلاس‌ها | جیم‌لیک" };

export default function ClassesPage() {
  return <Suspense><RoleGate allow={["club", "athlete"]}><ClassesPanel /></RoleGate></Suspense>;
}
