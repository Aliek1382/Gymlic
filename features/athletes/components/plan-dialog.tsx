"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Apple, Dumbbell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { PlanKind, PlanTarget } from "../types/athlete-types";

const PlanEditor = dynamic(() => import("./plan-editor").then(module => module.PlanEditor), {
  ssr: false,
  loading: () => <Skeleton className="fixed inset-x-4 bottom-4 z-50 mx-auto h-12 max-w-sm" role="status" aria-label="در حال باز کردن ویرایشگر" />,
});

export function PlanDialog({ kind, target, athleteName, initialOpen = false, label }: {
  kind: PlanKind;
  target: PlanTarget;
  athleteName: string;
  initialOpen?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(initialOpen);
  const Icon = kind === "workout" ? Dumbbell : Apple;

  return (
    <>
      <Button size="sm" variant="outline" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon />
        {label ?? (kind === "workout" ? "برنامه تمرینی" : "برنامه غذایی")}
      </Button>
      {open && <PlanEditor kind={kind} target={target} athleteName={athleteName} onClose={() => setOpen(false)} />}
    </>
  );
}
