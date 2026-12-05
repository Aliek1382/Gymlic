"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Clock, Construction, ShieldAlert } from "lucide-react";

import { CoachOfflinePreparation } from "@/components/pwa/coach-offline-preparation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { RouteLoading } from "@/components/layout/route-loading";
import { ROLE_LABEL } from "@/components/layout/sidebar-nav";
import { AccessBlockedNotice } from "@/components/access-blocked-notice";
import { useAuthContext } from "@/features/authentication/hooks/use-auth-context";
import { usePublicSettings } from "@/features/site-settings";
import { useSignOut } from "@/features/authentication/hooks/use-sign-out";
import { Button } from "@/components/ui/button";
import { isAndroidApp } from "@/lib/native-session";

const AthleteOfflinePreparation = dynamic(() => import("@/components/pwa/athlete-offline-preparation").then(m => m.AthleteOfflinePreparation), { ssr: false });
const InboxClassesOfflinePreparation = dynamic(() => import("@/components/pwa/inbox-classes-offline-preparation").then(m => m.InboxClassesOfflinePreparation), { ssr: false });

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { data: context, isPending, isError } = useAuthContext();
  const { maintenance } = usePublicSettings();
  const signOut = useSignOut();
  const [prepareOffline, setPrepareOffline] = useState(false);
  const native = isAndroidApp();

  useEffect(() => {
    if (!context?.userId) return;
    // Let the active screen request its data before warming other routes.
    const timer = window.setTimeout(() => setPrepareOffline(true), 2500);
    return () => window.clearTimeout(timer);
  }, [context?.userId]);

  // The Redirect Rules used to run in a Server Component, before any HTML was
  // sent. Under `output: "export"` the shell is already in the browser by the
  // time the session is known, so each rule becomes a client-side replace()
  // and the layout renders its loading state until one of them settles.
  useEffect(() => {
    if (isPending) return;

    if (!context) {
      // An error is a failed request (offline), not a missing session.
      if (!isError) router.replace("/login");
      return;
    }
    // Rule 2 / Rule 7 — role must be chosen before anything else.
    if (!context.accountType) {
      router.replace("/choose-role");
      return;
    }
    // Club role must own a club before reaching the panel.
    if (context.accountType === "club" && !context.activeMembership && !native) {
      router.replace("/create-club");
      return;
    }
    // An Athlete reaches the panel through a Trainer, or — since clubs can
    // invite members directly — through an active club membership. With
    // neither, there is nothing to show them yet.
    if (
      context.accountType === "athlete" &&
      !context.hasTrainer &&
      !context.activeMembership
    ) {
      router.replace("/invitation");
    }
  }, [context, isPending, isError, native, router]);

  if (isError && !context) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6 text-center text-sm text-muted-foreground">
        ارتباط با سرور برقرار نشد و داده‌ای از قبل ذخیره نشده است. اتصال اینترنت را
        بررسی کنید و صفحه را دوباره بارگذاری کنید.
      </div>
    );
  }

  if (isPending || !context) return <RouteLoading />;

  // Maintenance mode, switched on from /admin/settings. The API refuses
  // everyone but platform admins meanwhile, so the panel would only fail.
  if (maintenance.enabled && !context.isPlatformAdmin) {
    return (
      <AccessBlockedNotice
        icon={Construction}
        title="جیم‌لیک در حال به‌روزرسانی است"
        description={
          maintenance.message ||
          "در حال انجام کارهای فنی روی سایت هستیم. لطفاً کمی بعد دوباره سر بزنید."
        }
      />
    );
  }

  // A platform admin can suspend any account — block the panel entirely
  // rather than letting a suspended user reach a half-working dashboard.
  if (context.isSuspended) {
    return (
      <AccessBlockedNotice
        icon={ShieldAlert}
        title="حساب شما مسدود شده است"
        description="دسترسی شما به پنل جیم‌لیک توسط مدیریت پلتفرم موقتاً مسدود شده است. برای پیگیری با پشتیبانی تماس بگیرید."
      />
    );
  }

  // A club not yet approved by the platform admin (new default: 'pending'),
  // or one an admin has suspended, is unusable for everyone tied to it —
  // owner, trainer, or reception — until the admin flips it back to
  // 'active' in /admin/clubs.
  if (context.activeMembership && context.activeMembership.clubStatus !== "active") {
    const isPendingClub = context.activeMembership.clubStatus === "pending";
    return (
      <AccessBlockedNotice
        icon={isPendingClub ? Clock : ShieldAlert}
        title={
          isPendingClub
            ? "باشگاه در انتظار تایید مدیریت است"
            : "دسترسی این باشگاه موقتاً معلق شده است"
        }
        description={
          isPendingClub
            ? `باشگاه «${context.activeMembership.clubName}» هنوز توسط مدیریت جیم‌لیک تایید نشده است. پس از تایید، دسترسی شما به‌طور خودکار فعال می‌شود.`
            : `باشگاه «${context.activeMembership.clubName}» توسط مدیریت جیم‌لیک معلق شده است. برای پیگیری با پشتیبانی تماس بگیرید.`
        }
      />
    );
  }

  // The effect above is already redirecting for each of these; rendering the
  // loading state keeps the panel from flashing in the meantime.
  if (!context.accountType) return <RouteLoading />;
  if (context.accountType === "club" && !context.activeMembership && !native) {
    return <RouteLoading />;
  }
  if (
    context.accountType === "athlete" &&
    !context.hasTrainer &&
    !context.activeMembership
  ) {
    return <RouteLoading />;
  }

  if (native && context.accountType === "club") {
    return <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 text-center">
      <h1 className="text-xl font-bold">پنل باشگاه</h1>
      <p className="text-sm text-muted-foreground">برای مدیریت باشگاه با همین حساب وارد پنل وب جیم‌لیک شوید.</p>
      <Button asChild variant="outline"><a href="https://gymlic-panel.ir/dashboard/">باز کردن پنل وب</a></Button>
      <Button type="button" onClick={() => signOut.mutate()} disabled={signOut.isPending}>خروج از حساب</Button>
      {signOut.isError && <p role="alert" className="text-sm text-destructive">خروج کامل نشد. دوباره تلاش کن.</p>}
    </main>;
  }

  const fullName =
    [context.firstName, context.lastName].filter(Boolean).join(" ") ||
    context.phone ||
    "کاربر جیم‌لیک";

  return (
    <DashboardShell
      accountType={context.accountType}
      fullName={fullName}
      roleLabel={ROLE_LABEL[context.accountType]}
      avatarUrl={context.avatarUrl}
      userId={context.userId}
    >
      {prepareOffline && context.accountType === "athlete" && <AthleteOfflinePreparation athleteId={context.userId} />}
      {!native && context.accountType === "trainer" && <CoachOfflinePreparation />}
      {!native && prepareOffline && (context.accountType === "athlete" || context.accountType === "trainer") && <InboxClassesOfflinePreparation />}
      {prepareOffline && context.accountType === "club" && context.activeMembership &&
        (context.activeMembership.role === "owner" || context.activeMembership.role === "reception") && (
          <InboxClassesOfflinePreparation clubId={context.activeMembership.clubId} />
        )}
      {children}
    </DashboardShell>
  );
}
