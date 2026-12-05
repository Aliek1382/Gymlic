"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  LogOut,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { OfflineQueueBadge } from "@/components/pwa/offline-queue-badge";
import { useAuthContext } from "@/features/authentication/hooks/use-auth-context";
import { useSignOut } from "@/features/authentication/hooks/use-sign-out";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { SupportMenu } from "@/features/site-settings";
import { GlobalSearch } from "./global-search";
import { MobileSidebar } from "./mobile-sidebar";
import { SIDEBAR_NAV, flattenNav } from "./sidebar-nav";
import type { AccountType } from "@/types/database.types";
import { BrandName } from "@/components/brand/brand-mark";

interface DashboardHeaderProps {
  accountType: AccountType;
  fullName: string;
  roleLabel: string;
  avatarUrl: string | null;
  userId: string;
}

export function DashboardHeader({
  accountType,
  fullName,
  roleLabel,
  avatarUrl,
  userId,
}: DashboardHeaderProps) {
  const signOut = useSignOut();
  // Any admin, a limited role included, gets the way into /admin.
  const { data: context } = useAuthContext();
  const pathname = usePathname();
  const initials = fullName.trim().slice(0, 2) || "کا";
  const pageTitle =
    flattenNav(SIDEBAR_NAV[accountType]).find(
      (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
    )?.label ?? "داشبورد";

  return (
    <header className="sticky top-0 z-30 flex items-center gap-4 border-b border-border bg-background/95 px-4 py-3 backdrop-blur sm:px-6">
      <MobileSidebar accountType={accountType} />

      <DropdownMenu>
        <DropdownMenuTrigger className="flex items-center gap-3 rounded-xl p-1.5 text-right outline-none hover:bg-muted">
          <Avatar>
            {avatarUrl && <AvatarImage src={avatarUrl} alt={fullName} />}
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
          <div className="hidden sm:block">
            <p className="text-sm font-semibold leading-tight text-foreground">
              {fullName}
            </p>
            <p className="text-xs leading-tight text-muted-foreground">
              {roleLabel}
            </p>
          </div>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href="/settings">
              <UserIcon />
              تنظیمات حساب
            </Link>
          </DropdownMenuItem>
          {context?.admin && (
            <DropdownMenuItem asChild>
              <Link href="/admin">
                <ShieldCheck />
                پنل مدیریت
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => signOut.mutate()}
            disabled={signOut.isPending}
          >
            <LogOut />
            خروج
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <SupportMenu />

      <OfflineQueueBadge />

      <NotificationBell userId={userId} />

      <GlobalSearch accountType={accountType} />

      <div className="hidden items-center gap-1.5 text-sm text-muted-foreground lg:flex">
        <span className="text-foreground"><BrandName /></span>
        <ChevronLeft className="size-4" />
        <span className="font-medium text-foreground">{pageTitle}</span>
      </div>
    </header>
  );
}
