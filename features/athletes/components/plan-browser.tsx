"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import {
  Apple,
  CheckCircle2,
  ChevronLeft,
  Download,
  Dumbbell,
  Loader2,
  Pencil,
  Search,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { PlanDialog } from "./plan-dialog";
import { formatPersianDate, toPersianDigits } from "@/lib/persian";
import { getErrorMessage } from "@/lib/get-error-message";
import { cn } from "@/lib/utils";
import { PlanInvoicePanel } from "@/features/invoices/components/plan-invoice-panel";
import { EmptyState } from "@/features/dashboard/components/shared/empty-state";
import { TableCardSkeleton } from "@/features/dashboard/components/shared/dashboard-skeleton";
import { ATHLETE_SORT_LABEL, type AthleteSortOrder } from "../constants/athletes";
import { useAthletes } from "../hooks/use-athletes";
import { useCompletePlan } from "../hooks/use-complete-plan";
import { usePlanPrint } from "../hooks/use-plan-print";
import { usePlans } from "../hooks/use-plans";
import { HiddenPlansNote } from "./hidden-plans-note";
import { useSavePlan } from "../hooks/use-save-plan";
import { nutritionPlanMealsKey } from "../hooks/use-nutrition-plan-meals";
import { workoutPlanDaysKey } from "../hooks/use-workout-plan-days";
import { appendLine, insertLineUnderHeading } from "../utils/workout-plan-text";
import { planSchema, type PlanFormValues } from "../validators/athlete-schemas";
import type { PlanEntry } from "../services/athlete-service";
import type { PlanKind } from "../types/athlete-types";
import type { NutritionPlanMeal } from "../types/nutrition-plan-builder-types";
import type { WorkoutPlanDay } from "../types/workout-plan-builder-types";
import { NutritionFormatHint } from "./nutrition-format-hint";
import { PlanComments } from "./plan-comments";
import { PlanFormatHint } from "./plan-format-hint";
import { PlanPrintArea } from "./plan-print-area";
import { PlanSections } from "./plan-sections";
import { StructuredNutritionBuilder } from "./structured-nutrition-builder";
import { StructuredWorkoutBuilder } from "./structured-workout-builder";
import { TextWorkoutMediaEditor } from "./text-workout-media-editor";
import { WorkoutScheduleFields } from "./workout-schedule-fields";
import { currentWorkoutPlanId, WORKOUT_SCHEDULE_LABEL, workoutToday, type WorkoutSchedule } from "../utils/workout-period";
import { NutritionDayBuilder } from "./nutrition-day-builder";
import { WorkoutDayBuilder } from "./workout-day-builder";

const ICON_BY_KIND = { workout: Dumbbell, nutrition: Apple } as const;

// A finalized plan can only be edited for a few days after it was
// assigned; drafts are always editable since they were never "published".
const EDIT_WINDOW_DAYS = 4;

function canEditPlan(plan: PlanEntry): boolean {
  if (plan.status === "draft") return true;
  const assignedAt = new Date(plan.assignedAt).getTime();
  const daysSinceAssigned = (Date.now() - assignedAt) / (1000 * 60 * 60 * 24);
  return daysSinceAssigned <= EDIT_WINDOW_DAYS;
}

export function PlanBrowser({
  kind,
  currentUserId,
  trainerName,
  trainerAvatarUrl,
}: {
  kind: PlanKind;
  currentUserId: string;
  trainerName?: string | null;
  trainerAvatarUrl?: string | null;
}) {
  const Icon = ICON_BY_KIND[kind];
  const athletes = useAthletes();
  const searchParams = useSearchParams();
  const requestedAthleteId = searchParams.get("athlete");
  const creatingPlan = searchParams.get("new") === "1";
  const requestedPlanId = searchParams.get("plan");
  const linkedAthlete = athletes.data?.find(athlete => athlete.id === requestedAthleteId);
  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState<AthleteSortOrder>("newest");
  const [manualAthlete, setSelectedAthlete] = useState<{
    id: string;
    name: string;
    birthDate: string | null;
    avatarUrl: string | null;
  } | null>(null);
  const [manualPlan, setSelectedPlan] = useState<PlanEntry | null>(null);
  const [editingPlan, setEditingPlan] = useState<PlanEntry | null>(null);
  const selectedAthlete = requestedAthleteId ? linkedAthlete : manualAthlete;

  const filteredAthletes = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = (athletes.data ?? []).filter((athlete) =>
      athlete.name.toLowerCase().includes(query)
    );
    return list.sort((a, b) => {
      switch (sortOrder) {
        case "newest":
          return b.joinedAt.localeCompare(a.joinedAt);
        case "oldest":
          return a.joinedAt.localeCompare(b.joinedAt);
        case "most-workout":
          return b.workoutPlanCount - a.workoutPlanCount;
        case "fewest-workout":
          return a.workoutPlanCount - b.workoutPlanCount;
        case "most-nutrition":
          return b.nutritionPlanCount - a.nutritionPlanCount;
        case "fewest-nutrition":
          return a.nutritionPlanCount - b.nutritionPlanCount;
      }
    });
  }, [athletes.data, search, sortOrder]);

  const plans = usePlans(
    kind,
    { athleteId: selectedAthlete?.id ?? "" },
    !!selectedAthlete
  );
  const linkedPlan = linkedAthlete ? plans.data?.find(plan => plan.id === requestedPlanId) : undefined;
  const selectedPlan = requestedPlanId ? linkedPlan : manualPlan;
  const savePlan = useSavePlan(kind, { athleteId: selectedAthlete?.id ?? "" });
  const completePlan = useCompletePlan(kind, {
    athleteId: selectedAthlete?.id ?? "",
  });
  const { plan: printingPlan, printPlan } = usePlanPrint();
  const queryClient = useQueryClient();

  // The most recently assigned plan that's actually in effect (not a draft,
  // not already completed/cancelled) — highlighted as what the athlete
  // should currently be following. Shifts automatically to a newer plan
  // once one is saved, since it's derived from assignedAt rather than
  // tracked as separate state.
  const latestPlanId = kind === "workout" ? currentWorkoutPlanId(plans.data ?? [], workoutToday())
    : plans.data?.find((plan) => plan.status === "active")?.id;

  const editForm = useForm<PlanFormValues>({
    resolver: zodResolver(planSchema),
    defaultValues: { title: "", description: "" },
  });
  // Which UI is showing for this edit session. Starts from the plan's saved
  // builder_mode, but — for a plan that's still "text" — a trainer can flip
  // it to "structured" mid-edit (and back) without losing anything: text
  // mode's two variants share one description field, and a structured
  // plan's days live in the database, not here. Once the plan is genuinely
  // "structured" on the server (it already has rows), it stays that way —
  // this session can't switch it back to text.
  const [editBuilderMode, setEditBuilderMode] = useState<"text" | "structured">("text");
  const [editTextMode, setEditTextMode] = useState<"picker" | "manual">("picker");
  const [editSchedule, setEditSchedule] = useState<WorkoutSchedule | null>(null);

  useEffect(() => {
    if (editingPlan) {
      editForm.reset({
        title: editingPlan.title,
        description: editingPlan.description ?? "",
      });
      setEditBuilderMode(editingPlan.workoutSchedule ? "structured" : editingPlan.builderMode);
      setEditTextMode("picker");
      setEditSchedule(editingPlan.workoutSchedule ?? null);
    }
  }, [editingPlan, editForm]);

  function handleInsertLine(heading: string | null, line: string) {
    const current = editForm.getValues("description") ?? "";
    const next = heading
      ? insertLineUnderHeading(current, heading, line)
      : appendLine(current, line);
    editForm.setValue("description", next, { shouldDirty: true });
  }

  function clearPlanLink(clearAthlete: boolean) {
    if (!requestedPlanId && !(clearAthlete && requestedAthleteId)) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("plan");
    if (clearAthlete) url.searchParams.delete("athlete");
    window.history.replaceState(null, "", url);
  }

  async function handleComplete(planId: string) {
    try {
      await completePlan.mutateAsync(planId);
      toast.success("برنامه به‌عنوان تکمیل‌شده علامت خورد.");
    } catch (error) {
      toast.error(getErrorMessage(error, "ثبت تکمیل برنامه با خطا مواجه شد."));
    }
  }

  async function onEditSubmit(values: PlanFormValues) {
    if (!editingPlan) return;
    try {
      await savePlan.mutateAsync({
        id: editingPlan.id,
        title: values.title,
        // A structured plan's body lives in workout_plan_days, not
        // description — the form's description field isn't rendered for it,
        // so its (empty) value is never what should be written back.
        description:
          editBuilderMode === "structured"
            ? editingPlan.description
            : values.description || null,
        status: editingPlan.status === "draft" ? "draft" : "active",
        workoutSchedule: editingPlan.status === "draft" && editBuilderMode === "structured" ? editSchedule : null,
      });
      toast.success("تغییرات ذخیره شد.");
      setEditingPlan(null);
    } catch (error) {
      toast.error(getErrorMessage(error, "ذخیره تغییرات با خطا مواجه شد."));
    }
  }

  if (athletes.isLoading) {
    return <TableCardSkeleton />;
  }

  if (selectedAthlete) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => {
            clearPlanLink(true);
            setSelectedAthlete(null);
          }}>
            <ChevronLeft />
            بازگشت به لیست ورزشکاران
          </Button>
          <PlanDialog
            key={selectedAthlete.id}
            kind={kind}
            target={{ athleteId: selectedAthlete.id }}
            athleteName={selectedAthlete.name}
            initialOpen={creatingPlan}
            label="ساخت برنامه جدید"
          />
        </div>

        {linkedAthlete && requestedPlanId && plans.isSuccess && !linkedPlan && (
          <p role="status" className="text-sm text-muted-foreground">برنامهٔ این اعلان در دسترس نیست. برنامه‌های موجود ورزشکار در ادامه آمده‌اند.</p>
        )}
        <Card className="gap-4 py-5">
          <div className="px-6">
            <CardTitle className="text-base">
              برنامه‌های {selectedAthlete.name}
            </CardTitle>
          </div>
          <div className="space-y-2 px-6">
            {plans.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : !plans.data || plans.data.length === 0 ? (
              <EmptyState
                icon={Icon}
                title="هنوز برنامه‌ای ثبت نشده است."
                description="با ورود به پروفایل ورزشکار می‌توانید برنامه جدیدی برایش ثبت کنید."
              />
            ) : (
              plans.data.map((plan) => (
                <div
                  key={plan.id}
                  className={cn(
                    "flex flex-col gap-3 rounded-xl border border-border p-4 transition-colors hover:bg-muted/50 sm:flex-row sm:items-center",
                    plan.id === latestPlanId &&
                      "border-primary ring-1 ring-primary/30"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedPlan(plan)}
                    className="min-w-0 flex-1 text-right"
                  >
                    <span className="truncate font-medium text-foreground">
                      {plan.title}
                    </span>
                  </button>
                  <span className="flex flex-wrap items-center gap-2">
                    {plan.id === latestPlanId && (
                      <Badge variant="info">آخرین برنامه</Badge>
                    )}
                    {plan.status === "draft" && (
                      <Badge variant="warning">پیش‌نویس</Badge>
                    )}
                    {plan.locked && <Badge variant="warning">قفل تا پرداخت</Badge>}
                    {plan.status === "completed" && (
                      <Badge variant="success">تکمیل‌شده</Badge>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {formatPersianDate(new Date(plan.assignedAt))}
                    </span>
                    {plan.status === "active" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={completePlan.isPending}
                        onClick={() => handleComplete(plan.id)}
                      >
                        <CheckCircle2 />
                        تکمیل شد
                      </Button>
                    )}
                    {canEditPlan(plan) && (
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => setEditingPlan(plan)}
                        aria-label="ویرایش برنامه"
                      >
                        <Pencil className="size-4" />
                      </Button>
                    )}
                  </span>
                </div>
              ))
            )}
            {selectedAthlete && (
              <HiddenPlansNote kind={kind} target={{ athleteId: selectedAthlete.id }} />
            )}
          </div>
        </Card>

        <Dialog
          open={!!selectedPlan}
          onOpenChange={(open) => {
            if (open) return;
            clearPlanLink(false);
            setSelectedPlan(null);
          }}
        >
          {selectedPlan && (
            <DialogContent
              className={selectedPlan.builderMode === "structured" ? "sm:max-w-2xl" : undefined}
            >
              <DialogHeader>
                <DialogTitle>{selectedPlan.title}</DialogTitle>
                <DialogDescription>
                  تخصیص داده شده در{" "}
                  {formatPersianDate(new Date(selectedPlan.assignedAt))}
                </DialogDescription>
              </DialogHeader>
              {selectedPlan.status === "completed" && (
                <Button asChild size="sm" variant="outline" className="w-fit">
                  <Link href={`/athletes/profile?id=${selectedAthlete.id}`}>پروندهٔ ورزشکار و ثبت برنامهٔ جدید</Link>
                </Button>
              )}
              <PlanSections
                planId={selectedPlan.id}
                schedule={selectedPlan.workoutSchedule}
                description={selectedPlan.description}
                kind={kind}
                builderMode={selectedPlan.builderMode}
              />
              {selectedAthlete && (
                <PlanInvoicePanel
                  kind={kind}
                  planId={selectedPlan.id}
                  athleteId={selectedAthlete.id}
                />
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full"
                onClick={() =>
                  printPlan({
                    kind,
                    title: selectedPlan.title,
                    description: selectedPlan.description,
                    assignedAt: selectedPlan.assignedAt,
                    athleteName: selectedAthlete?.name,
                    athleteBirthDate: selectedAthlete?.birthDate,
                    athleteAvatarUrl: selectedAthlete?.avatarUrl,
                    trainerName: trainerName ?? undefined,
                    trainerAvatarUrl,
                    builderMode: selectedPlan.builderMode,
                    structuredDays: queryClient.getQueryData<WorkoutPlanDay[]>(
                      workoutPlanDaysKey(selectedPlan.id)
                    ),
                    structuredMeals: queryClient.getQueryData<NutritionPlanMeal[]>(
                      nutritionPlanMealsKey(selectedPlan.id)
                    ),
                  })
                }
              >
                <Download />
                دانلود PDF
              </Button>
              <div className="space-y-2 border-t border-border pt-4">
                <p className="text-sm font-medium text-foreground">
                  گفتگو درباره این برنامه
                </p>
                <PlanComments
                  kind={kind}
                  assignmentId={selectedPlan.id}
                  currentUserId={currentUserId}
                  isDraft={selectedPlan.status === "draft"}
                />
              </div>
            </DialogContent>
          )}
        </Dialog>

        <Dialog
          open={!!editingPlan}
          onOpenChange={(open) => !open && setEditingPlan(null)}
        >
          {editingPlan && (
            <DialogContent
              className={cn(
                "max-h-[calc(100dvh-1rem)] grid-cols-[minmax(0,1fr)] overflow-x-hidden overscroll-contain p-4 sm:max-h-[85vh] sm:p-6",
                editBuilderMode === "structured" && "sm:max-w-2xl",
                // The meal cards need the width more than the gutter on a phone.
                kind === "nutrition" && editBuilderMode === "structured" && "p-4 sm:p-6"
              )}
            >
              <DialogHeader>
                <DialogTitle>ویرایش برنامه</DialogTitle>
                <DialogDescription>
                  {editingPlan.status === "draft"
                    ? "این پیش‌نویس را ویرایش کنید."
                    : `تا ${EDIT_WINDOW_DAYS} روز پس از ثبت نهایی قابل ویرایش است.`}
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={editForm.handleSubmit(onEditSubmit)}
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label htmlFor="edit-plan-title">عنوان برنامه</Label>
                  <Input
                    id="edit-plan-title"
                    {...editForm.register("title")}
                  />
                  {editForm.formState.errors.title && (
                    <p className="text-xs text-destructive">
                      {editForm.formState.errors.title.message}
                    </p>
                  )}
                </div>

                {/* Once the plan is genuinely structured on the server (it
                    already has rows), there's no going back to text for it —
                    the toggle only shows while it's still "text". */}
                {editingPlan.builderMode === "text" && (
                  <div className="space-y-1.5">
                    <Label>روش نوشتن برنامه</Label>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          editBuilderMode === "text" && editTextMode === "picker"
                            ? "default"
                            : "outline"
                        }
                        onClick={() => {
                          setEditBuilderMode("text");
                          setEditTextMode("picker");
                        }}
                      >
                        نوشتن با انتخاب‌گر
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={
                          editBuilderMode === "text" && editTextMode === "manual"
                            ? "default"
                            : "outline"
                        }
                        onClick={() => {
                          setEditBuilderMode("text");
                          setEditTextMode("manual");
                        }}
                      >
                        تایپ دستی
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={editBuilderMode === "structured" ? "default" : "outline"}
                        onClick={() => setEditBuilderMode("structured")}
                      >
                        {kind === "workout"
                          ? "ساخت ساختاریافته (روز به روز)"
                          : "ساخت ساختاریافته (وعده به وعده)"}
                      </Button>
                    </div>
                  </div>
                )}

                {kind === "workout" && editBuilderMode === "structured" && (
                  editingPlan.status === "draft"
                    ? <WorkoutScheduleFields value={editSchedule} onChange={setEditSchedule} />
                    : editSchedule && <p className="text-sm text-muted-foreground">{WORKOUT_SCHEDULE_LABEL[editSchedule.mode]}</p>
                )}
                {editBuilderMode === "structured" ? (
                  // Everything below the title autosaves through
                  // WorkoutPlanBuilderController / NutritionPlanBuilderController —
                  // there's nothing else for this form's submit to do.
                  kind === "workout" ? (
                    <StructuredWorkoutBuilder key={editingPlan.id} assignmentId={editingPlan.id} schedule={editSchedule} />
                  ) : (
                    <StructuredNutritionBuilder
                      assignmentId={editingPlan.id}
                      athleteId={selectedAthlete?.id ?? null}
                    />
                  )
                ) : (
                  <>
                    {kind === "workout" && editTextMode === "picker" && (
                      <WorkoutDayBuilder onInsertLine={handleInsertLine} />
                    )}
                    {kind === "nutrition" && editTextMode === "picker" && (
                      <NutritionDayBuilder onInsertLine={handleInsertLine} />
                    )}

                    <div className="space-y-2">
                      <Label htmlFor="edit-plan-description">
                        توضیحات (اختیاری)
                      </Label>
                      <textarea
                        id="edit-plan-description"
                        rows={6}
                        className="w-full rounded-xl border border-input bg-transparent px-4 py-2 text-sm shadow-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
                        {...editForm.register("description")}
                      />
                      {kind === "workout" && (
                        <p className="text-xs text-muted-foreground">
                          اگر درمورد سیستم انجام دادن حرکات توضیحی دارید اضافه
                          کنید، مثل انجام حرکت به شکل سوپر ست یا دراپ ست و ...
                        </p>
                      )}
                      {kind === "workout" && editTextMode === "manual" && <PlanFormatHint />}
                      {kind === "nutrition" && editTextMode === "manual" && <NutritionFormatHint />}
                    </div>
                    {kind === "workout" && <TextWorkoutMediaEditor key={editingPlan.id}
                      planId={editingPlan.id} description={editingPlan.description} />}
                  </>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={savePlan.isPending}
                >
                  {savePlan.isPending && <Loader2 className="animate-spin" />}
                  ذخیرهٔ تغییرات
                </Button>
              </form>
            </DialogContent>
          )}
        </Dialog>

        <PlanPrintArea plan={printingPlan} />
      </div>
    );
  }

  if ((athletes.data?.length ?? 0) === 0) {
    return (
      <Card className="py-5">
        <EmptyState
          icon={Users}
          title="هنوز ورزشکاری ثبت نشده است."
          description="ابتدا از بخش ورزشکاران، یک ورزشکار اضافه کنید."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {requestedAthleteId && (
        <p role="status" className="text-sm text-muted-foreground">پروندهٔ مربوط به این اعلان در فهرست فعلی شما نیست.</p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی نام و نام خانوادگی ورزشکار..."
            className="pr-10"
          />
        </div>
        <Select
          value={sortOrder}
          onValueChange={(value) => setSortOrder(value as AthleteSortOrder)}
        >
          <SelectTrigger className="sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(ATHLETE_SORT_LABEL) as AthleteSortOrder[]).map((value) => (
              <SelectItem key={value} value={value}>
                {ATHLETE_SORT_LABEL[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {filteredAthletes.length === 0 ? (
        <Card className="py-5">
          <EmptyState
            icon={Search}
            title="نتیجه‌ای پیدا نشد."
            description="ورزشکاری با این نام و نام خانوادگی پیدا نشد."
          />
        </Card>
      ) : (
        <Card className="gap-4 py-5">
          <div className="space-y-2 px-6">
            {filteredAthletes.map((athlete) => (
              <button
                key={athlete.id}
                type="button"
                onClick={() => {
                  clearPlanLink(true);
                  setSelectedAthlete(athlete);
                }}
                className="flex w-full items-center gap-3 rounded-xl border border-border p-4 text-right transition-colors hover:bg-muted/50"
              >
                <Avatar className="size-9">
                  <AvatarFallback className="text-xs">
                    {athlete.name.slice(0, 2)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">
                    {athlete.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    عضویت از {formatPersianDate(new Date(athlete.joinedAt))} ·{" "}
                    {toPersianDigits(athlete.workoutPlanCount)} برنامه تمرینی ·{" "}
                    {toPersianDigits(athlete.nutritionPlanCount)} برنامه غذایی
                  </p>
                </div>
                <ChevronLeft className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
