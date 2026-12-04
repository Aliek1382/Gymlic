"use client";

import { useAuthContext } from "@/features/authentication/hooks/use-auth-context";
import { ClubClassesPage } from "./club-classes-page";
import { MemberClassesPage } from "./member-classes-page";

export function ClassesPanel() {
  const { data } = useAuthContext();
  return data?.accountType === "club" ? <ClubClassesPage /> : <MemberClassesPage />;
}
