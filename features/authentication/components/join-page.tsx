"use client";

import { Frown } from "lucide-react";

import { RouteLoading } from "@/components/layout/route-loading";
import { useRouteParam } from "@/lib/route-params";
import {
  useAuthContext,
  useInvitationPreview,
} from "../hooks/use-auth-context";
import { AuthShell } from "./auth-shell";
import { JoinForm } from "./join-form";
import { JoinSignedInForm } from "./join-signed-in-form";

export function JoinPage() {
  // /join/<code> is emitted once as a shell and the host rewrites every real
  // code onto it, so the code comes from the URL rather than route params.
  const code = useRouteParam();
  const { data: invitation, isPending: invitePending } = useInvitationPreview(
    code ?? ""
  );
  const { data: context, isPending: contextPending } = useAuthContext();

  if (code === null || invitePending || contextPending) return <RouteLoading />;

  if (!invitation) {
    return (
      <AuthShell
        title="لینک نامعتبر است"
        description="این لینک دعوت منقضی شده یا قبلاً استفاده شده است. برای دریافت لینک جدید با باشگاه یا مربی خود تماس بگیرید."
      >
        <div className="flex justify-center py-4 text-muted-foreground">
          <Frown className="size-10" />
        </div>
      </AuthShell>
    );
  }

  const name = [invitation.firstName, invitation.lastName]
    .filter(Boolean)
    .join(" ");

  const inviter = invitation.clubName
    ? `باشگاه «${invitation.clubName}»`
    : "مربی شما";
  const asRole = invitation.invitedRole === "trainer" ? "به‌عنوان مربی " : invitation.invitedRole === "reception" ? "به‌عنوان مسئول پذیرش " : "";

  // Signing up is impossible for someone who already has an account, so a
  // signed-in visitor accepts the invite with the account they hold — the
  // usual case for a trainer already using Gymlic who is invited to a club.
  if (context) {
    const accountLabel =
      [context.firstName, context.lastName].filter(Boolean).join(" ") ||
      context.email ||
      context.phone ||
      "فعلی";

    return (
      <AuthShell
        title={name ? `خوش آمدید، ${name}` : "خوش آمدید"}
        description={`${inviter} شما را ${asRole}به جیم‌لیک دعوت کرده است.`}
      >
        <JoinSignedInForm
          code={code}
          invitedRole={invitation.invitedRole}
          accountLabel={accountLabel}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={name ? `خوش آمدید، ${name}` : "خوش آمدید"}
      description={`${inviter} شما را ${asRole}به جیم‌لیک دعوت کرده است. برای تکمیل ثبت‌نام، ایمیل و رمز عبور دلخواه خود را وارد کنید.`}
    >
      <JoinForm code={code} />
    </AuthShell>
  );
}
