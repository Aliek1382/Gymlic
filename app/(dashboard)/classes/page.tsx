import { ClubClassesPage } from "@/features/classes/club-classes-page";
import { RoleGate } from "@/features/authentication/components/role-gate";

export const metadata = { title: "کلاس‌ها | جیم‌لیک" };

export default function ClassesPage() {
  return <RoleGate allow={["club"]}><ClubClassesPage /></RoleGate>;
}
