import Link from "next/link";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function PlanSummaryCard({
  title, icon: Icon, action, primary = false, children,
}: {
  title: string;
  icon: LucideIcon;
  action?: { href: string; label: string };
  primary?: boolean;
  children: ReactNode;
}) {
  return (
    <Card className={cn("min-w-0 gap-3 p-4 sm:p-5", primary && "border-primary/35")}>
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon aria-hidden="true" className="size-4.5" />
        </span>
        <h2 className="text-base font-semibold">{title}</h2>
      </div>
      <div className="space-y-1.5 break-words text-sm">{children}</div>
      {action && (
        <Button asChild variant={primary ? "default" : "outline"} className="mt-auto min-h-11 w-full justify-between sm:w-fit">
          <Link href={action.href}>
            {action.label}
            <ChevronLeft aria-hidden="true" />
          </Link>
        </Button>
      )}
    </Card>
  );
}
