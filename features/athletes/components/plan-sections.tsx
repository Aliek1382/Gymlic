"use client";

import { hasQueryError } from "@/lib/api/api-error";
import { Suspense, useEffect, useId, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Check, Circle } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/get-error-message";
import { getToken } from "@/lib/api/client";
import { getPendingMutations, belongsToQueueSession, subscribePendingCount } from "@/lib/offline-queue";
import { isAndroidApp } from "@/lib/native-session";
import { formatPersianDate, toPersianDigits } from "@/lib/persian";
import { parseIsoDate } from "@/lib/iso-date";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { useToggleWorkoutDay } from "../hooks/use-toggle-workout-day";
import { workoutDayQueueKey } from "../services/workout-log-service";
import { useWeeklyWorkout } from "../hooks/use-weekly-workout";
import { ExerciseTracking } from "./exercise-tracking";
import { NutritionPlanSections } from "./nutrition-plan-sections";
import { StructuredNutritionSections } from "./structured-nutrition-sections";
import {
  hasExerciseRows,
  parsePlanDescription,
  sectionMuscleGroups,
  structuredDaysToSections,
  techniqueLabel,
  type ParsedExerciseRow,
  type ParsedSection,
  type PlanTechnique,
} from "../utils/workout-plan-parse";
import { dateFromKey, getTodayWeekday, headingWeekday, toDateKey } from "../utils/workout-plan-weekday";
import { TechniqueInfo } from "@/features/techniques";
import { OfflineGuideControls } from "@/features/exercises/components/offline-guide-controls";
import { exerciseGuideForMove, findGuideForTextLine } from "@/features/exercises/services/exercise-guide";
import { publicGuidePath } from "@/features/exercises/services/offline-guides";
import { ExerciseMediaButton } from "@/features/exercises/components/exercise-media";
import { planGuidePath, textGuideName, textGuidePath, useTextCoachMedia, type CoachGuide, type CoachMediaSlot } from "@/features/exercises/services/coach-exercise-media";
import { WorkoutNotificationTarget } from "./workout-notification-target";
import { useWorkoutPlanDays } from "../hooks/use-workout-plan-days";
import type { Weekday } from "../utils/workout-plan-text";
import type { PlanKind } from "../types/athlete-types";
import { useWorkoutToday } from "../hooks/use-workout-today";
import { addWorkoutDays, workoutWeek, type WorkoutSchedule } from "../utils/workout-period";
import { WEEKDAYS } from "../utils/workout-plan-text";

// The printable sheet already lays the plan out as day blocks and exercise
// rows; this renders the same parse on screen, so an athlete doesn't have
// to export a PDF to read their program as anything but one paragraph.

const TECHNIQUE_VARIANT: Record<
  Exclude<PlanTechnique, "normal">,
  "info" | "secondary" | "warning"
> = {
  superset: "info",
  triset: "secondary",
  dropset: "warning",
};

// Shared by the column header and every straight-sets row so the two line up.
const ROW_GRID = "grid grid-cols-[1.25rem_1fr_2.25rem_2.75rem] items-center gap-x-2";

// Bordered rather than filled so the same chip reads on a row, on a muted
// day heading, and on the tinted heading of today's block. Quiet enough to
// sit on every row without competing with the exercise name.
const GROUP_CHIP =
  "shrink-0 rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground";

// Resolved after mount rather than during render: the server renders in UTC
// and the athlete's browser in local time, which can disagree on which day
// it is and would trip a hydration mismatch.
function useTodayWeekday(enabled: boolean): Weekday | null {
  const [today, setToday] = useState<Weekday | null>(null);

  useEffect(() => {
    setToday(enabled ? getTodayWeekday() : null);
  }, [enabled]);

  return today;
}

function restLine(row: ParsedExerciseRow): string | null {
  const parts = [
    row.rest.betweenSets && `استراحت بین ست‌ها: ${row.rest.betweenSets}`,
    row.rest.betweenExercises && `استراحت تا حرکت بعد: ${row.rest.betweenExercises}`,
    row.weightKg != null && `وزن: ${toPersianDigits(row.weightKg)} کیلوگرم`,
    row.note && row.note,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" • ") : null;
}

function ExerciseRow({ row, index, planId, textGuide }: {
  row: ParsedExerciseRow; index: number; planId: string; textGuide: (name: string) => CoachGuide | undefined;
}) {
  const label = techniqueLabel(row.technique);
  const rest = restLine(row);
  const number = toPersianDigits(index);

  if (row.technique === "normal") {
    const move = row.moves[0];
    const coachGuide = row.coachGuide && move.entryId
      ? { path: planGuidePath(planId, row.coachGuide.dayId, move.entryId), slots: row.coachGuide.slots }
      : textGuide(move.name);
    return (
      <div className={cn(ROW_GRID, "border-t border-border py-2")}>
        <span className="text-center text-xs font-bold text-muted-foreground">
          {number}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {row.muscleGroup && (
              <span className={GROUP_CHIP}>{row.muscleGroup}</span>
            )}
            <p className="text-sm font-medium text-foreground">{move.name}</p>
            <ExerciseMediaButton name={move.name} {...exerciseGuideForMove(move, row)} coachGuide={coachGuide} />
            {row.customTechnique && (
              <TechniqueInfo
                name={row.customTechnique.name}
                description={row.customTechnique.description}
              />
            )}
          </div>
          {rest && <p className="mt-0.5 text-xs text-muted-foreground">{rest}</p>}
        </div>
        <span className="text-center text-sm font-bold text-primary">
          {row.sets ? toPersianDigits(row.sets) : "—"}
        </span>
        <span className="text-center text-sm font-bold text-primary">
          {move.reps ? toPersianDigits(move.reps) : "—"}
        </span>
      </div>
    );
  }

  // Superset / tri-set / drop-set don't fit the sets × reps columns, so they
  // take the full width under their own technique badge.
  return (
    <div className="flex items-start gap-2 border-t border-border py-2">
      <span className="w-5 shrink-0 pt-0.5 text-center text-xs font-bold text-muted-foreground">
        {number}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {row.muscleGroup && (
            <span className={GROUP_CHIP}>{row.muscleGroup}</span>
          )}
          {label && (
            <Badge variant={TECHNIQUE_VARIANT[row.technique]}>{label}</Badge>
          )}
          {row.sets && (
            <Badge variant="outline">{toPersianDigits(row.sets)} دور</Badge>
          )}
          {row.drops && (
            <Badge variant="outline">
              {row.drops.map((drop) => toPersianDigits(drop)).join(" ← ")} تکرار
            </Badge>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-foreground">
          {row.moves.map((move, index) => (
            <span key={index} className="inline-flex flex-wrap items-center gap-1">
              {index > 0 && <span aria-hidden="true">+</span>}
              <span>{move.name}{move.reps && ` × ${toPersianDigits(move.reps)} تکرار`}</span>
              <ExerciseMediaButton name={move.name} {...exerciseGuideForMove(move)} coachGuide={textGuide(move.name)} />
            </span>
          ))}
        </div>
        {rest && <p className="mt-0.5 text-xs text-muted-foreground">{rest}</p>}
      </div>
    </div>
  );
}

// A day's "انجام دادم" control, or null for a section that can't be ticked
// (no heading means no day_key to log it under, and only the plan in effect
// is tickable at all).
interface DayTick {
  done: boolean;
  pending: boolean;
  queued: boolean;
  onToggle: () => void;
}

const EMPTY_PENDING_WRITES: ReturnType<typeof getPendingMutations> = [];

function PlanSection({
  section,
  isToday,
  tick,
  trackingPlan, sectionIndex, planId, textCoachMedia,
  collapsible = false,
  sessionDate,
  logDate,
}: {
  trackingPlan?: string;
  planId: string;
  textCoachMedia?: Record<string, CoachMediaSlot[]>;
  sectionIndex: number;
  section: ParsedSection;
  isToday: boolean;
  tick: DayTick | null;
  collapsible?: boolean;
  sessionDate?: string;
  logDate?: string;
}) {
  const exerciseCount = section.rows.filter((row) => row.kind === "exercise").length;
  const groups = sectionMuscleGroups(section);
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const contentId = useId();
  const showContents = !collapsible || (expanded ?? isToday);
  let number = 0;
  function textGuide(name: string) {
    const slots = textCoachMedia?.[textGuideName(name)];
    return slots?.length ? { path: textGuidePath(planId, name), slots } : undefined;
  }

  return (
    <section
      className={cn(
        "overflow-hidden rounded-xl border border-border",
        isToday && "border-primary ring-1 ring-primary/30"
      )}
    >
      {section.heading && (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2",
            isToday ? "bg-primary/10" : "bg-muted/50"
          )}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-block h-3.5 w-1 rounded-full bg-primary" />
            <h3
              data-workout-plan={tick ? trackingPlan : undefined}
              data-workout-session={tick ? section.sessionKey ?? section.heading : undefined}
              tabIndex={tick ? -1 : undefined}
              className="scroll-mt-24 text-sm font-bold text-foreground focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
            >
              {section.heading}
            </h3>
            {groups.map((group) => (
              <span key={group} className={GROUP_CHIP}>
                {group}
              </span>
            ))}
            {isToday && <Badge variant="info">امروز</Badge>}
            {sessionDate && <span className="text-xs text-muted-foreground">{formatPersianDate(parseIsoDate(sessionDate))}</span>}
          </div>
          <div className="flex items-center gap-2">
            {exerciseCount > 0 && (
              <span className="text-xs text-muted-foreground">
                {toPersianDigits(exerciseCount)} حرکت
              </span>
            )}
            {collapsible && (
              <Button type="button" size="sm" variant="ghost" aria-expanded={showContents} aria-controls={contentId}
                onClick={() => setExpanded(!showContents)}>
                {showContents ? "بستن حرکات" : "مشاهدهٔ حرکات"}
              </Button>
            )}
            {tick && (
              <Button
                size="sm"
                variant={tick.done ? "secondary" : "outline"}
                disabled={tick.pending}
                onClick={tick.onToggle}
              >
                {tick.done ? <Check /> : <Circle />}
                {tick.queued ? "در انتظار ارسال" : tick.done ? "انجام شد" : "انجام دادم"}
              </Button>
            )}
          </div>
        </div>
      )}

      <div id={contentId} hidden={!showContents} className="px-3 pb-2">
        {hasExerciseRows(section) && (
          <div className={cn(ROW_GRID, "pt-2 text-xs font-medium text-muted-foreground")}>
            <span />
            <span>حرکت</span>
            <span className="text-center">ست</span>
            <span className="text-center">تکرار</span>
          </div>
        )}

        {showContents && section.rows.map((row, rowIndex) => {
          if (row.kind === "text") {
            const guide = findGuideForTextLine(row.text);
            return (
              <div key={rowIndex} className="flex flex-wrap items-center gap-2 border-t border-border py-2 text-sm leading-6 text-muted-foreground first:border-t-0">
                <p>{row.text}</p>
                {guide && <ExerciseMediaButton name={guide.name} {...exerciseGuideForMove({ name: guide.nameEn })} coachGuide={textGuide(guide.name)} />}
              </div>
            );
          }
          number += 1;
          return <div key={rowIndex}>
            <ExerciseRow row={row} index={number} planId={planId} textGuide={textGuide} />
            {trackingPlan && row.moves.map((move, i) => {
              const key = move.exerciseId ?? move.name.trim().normalize();
              const slot = move.entryId ?? [sectionIndex, rowIndex, i, key].join("/");
              return <ExerciseTracking key={slot} planId={trackingPlan} slot={slot} exerciseKey={key} name={move.name} logDate={logDate} />;
            })}
          </div>;
        })}
      </div>
    </section>
  );
}

function WorkoutPlanSections({
  planId,
  description,
  isActivePlan,
  dayLogging,
  builderMode = "text",
  schedule,
  athleteView,
  todayOnly,
}: {
  planId: string;
  description: string | null;
  isActivePlan: boolean;
  dayLogging: boolean;
  builderMode?: "text" | "structured";
  schedule?: WorkoutSchedule | null;
  athleteView: boolean;
  todayOnly: boolean;
}) {
  const structuredDays = useWorkoutPlanDays(builderMode === "structured" ? planId : null);
  const textCoachMedia = useTextCoachMedia(builderMode === "text" ? planId : null);
  const date = useWorkoutToday(!!schedule);
  const currentWeek = schedule ? workoutWeek(schedule, date) : 0;
  const defaultWeek = schedule?.mode === "four_week" ? Math.min(4, Math.max(currentWeek, 1)) : 1;
  const [pickedWeek, setPickedWeek] = useState<number | null>(null);
  const selectedWeek = pickedWeek ?? (athleteView ? defaultWeek : 1);
  const displayedWeek = schedule?.mode === "weekly" ? Math.max(1, currentWeek) : selectedWeek;
  const weekStart = schedule ? addWorkoutDays(schedule.startsOn, (displayedWeek - 1) * 7) : null;
  const firstDay = weekStart ? getTodayWeekday(dateFromKey(weekStart)) : null;
  const dayOffset = (heading: string | null) => {
    const weekday = headingWeekday(heading);
    if (!weekday || !firstDay) return 7;
    return (WEEKDAYS.indexOf(weekday) - WEEKDAYS.indexOf(firstDay) + 7) % 7;
  };
  const allDays = structuredDays.data ?? [];
  const scheduledDays = schedule ? allDays.filter((day) => day.weekNumber === selectedWeek) : allDays;
  const sections =
    builderMode === "structured"
      ? structuredDaysToSections(scheduledDays)
      : parsePlanDescription(description);
  if (schedule) sections.sort((a, b) => dayOffset(a.heading) - dayOffset(b.heading));
  // A plan grouped by muscle group has no day to match against, so "today"
  // is only claimed once at least one heading names a weekday.
  const hasWeekdayHeadings = sections.some(
    (section) => headingWeekday(section.heading) !== null
  );
  const browserWeekday = useTodayWeekday(!schedule && isActivePlan && hasWeekdayHeadings);
  const today = schedule && isActivePlan ? getTodayWeekday(dateFromKey(date)) : browserWeekday;

  const ticksEnabled = isActivePlan && dayLogging;
  const weeklyWorkout = useWeeklyWorkout(ticksEnabled);
  const toggleDay = useToggleWorkoutDay(planId, !!schedule);
  const pendingWrites = useSyncExternalStore(subscribePendingCount, getPendingMutations, () => EMPTY_PENDING_WRITES);
  const { refetch: refetchDays } = structuredDays;
  const { refetch: refetchWeek } = weeklyWorkout;
  const refreshDays = athleteView && !!schedule && builderMode === "structured";
  useEffect(() => {
    if (refreshDays) void refetchDays();
    if (refreshDays && ticksEnabled) void refetchWeek();
    // At Tehran midnight the API may make a new session visible.
  }, [date, refreshDays, ticksEnabled, refetchDays, refetchWeek]);

  if (builderMode === "structured" && structuredDays.isLoading) {
    return <p className="text-sm text-muted-foreground">در حال بارگذاری برنامه...</p>;
  }
  // Without this a failed request looked like an empty plan: a blank card.
  if (builderMode === "structured" && hasQueryError(structuredDays)) {
    return (
      <p className="text-sm text-destructive">
        دریافت برنامه تمرینی با خطا مواجه شد. صفحه را دوباره بارگذاری کنید.
      </p>
    );
  }
  if (sections.length === 0 && !schedule) return null;

  const weekly = weeklyWorkout.data?.assignmentId === planId ? weeklyWorkout.data : null;
  const keys = new Set(weekly?.scheduledKeys);
  const keyOf = (section: ParsedSection) => section.sessionKey ?? section.heading;

  function tickFor(section: ParsedSection): DayTick | null {
    const dayKey = keyOf(section);
    if (!ticksEnabled || !dayKey || !keys.has(dayKey)) return null;
    const existingLogId = weekly?.doneKeys[dayKey] ?? null;
    const queueKey = workoutDayQueueKey(planId, dayKey, schedule ? date : toDateKey(new Date()));
    const queued = isAndroidApp() && pendingWrites.some(item =>
      item.replacementKey === queueKey && belongsToQueueSession(item, getToken())
    );
    return {
      done: queued || existingLogId !== null,
      pending: queued || (toggleDay.isPending && toggleDay.variables?.dayKey === dayKey),
      queued,
      onToggle: async () => {
        try {
          await toggleDay.mutateAsync({ dayKey, existingLogId });
        } catch (error) {
          toast.error(getErrorMessage(error, "ثبت تمرین با خطا مواجه شد."));
        }
      },
    };
  }

  const isScheduled = (section: ParsedSection) =>
    !ticksEnabled || keys.has(keyOf(section) ?? "");
  const todaysSection = today !== null && sections.some(
    section => isScheduled(section) && headingWeekday(section.heading) === today
  );
  const shownSections = schedule && todayOnly
    ? sections.filter((section) => headingWeekday(section.heading) === today && isScheduled(section))
    : sections;
  const startsLater = !!schedule && currentWeek === 0;
  const waitingForWeek = !!(schedule && athleteView && schedule.release !== "all" && selectedWeek > currentWeek);
  const readingCurrentWeek = !schedule || selectedWeek === defaultWeek;
  const hasWeekSessions = !schedule || Boolean(weekly?.sessionsPerWeek);
  const showsRest = today !== null && (!ticksEnabled || weekly) && !todaysSection
    && readingCurrentWeek && hasWeekSessions;

  return (
    <div className="space-y-2">
      {schedule?.mode === "four_week" && !todayOnly && (
        <Tabs value={String(selectedWeek)} onValueChange={(week) => setPickedWeek(Number(week))}>
          <TabsList aria-label="هفته‌های برنامه" className="h-auto w-full flex-wrap justify-start sm:w-auto">
            {[1, 2, 3, 4].map((week) => (
              <TabsTrigger key={week} value={String(week)}>هفتهٔ {toPersianDigits(week)}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      {schedule?.mode === "four_week" && weekStart && !todayOnly && (
        <p className="text-xs text-muted-foreground">
          {formatPersianDate(parseIsoDate(weekStart))} تا {formatPersianDate(parseIsoDate(addWorkoutDays(weekStart, 6)))}
        </p>
      )}
      {schedule && startsLater && athleteView && (
        <p className="rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">
          تمرین‌ها از {formatPersianDate(parseIsoDate(schedule.startsOn))} شروع می‌شوند.
        </p>
      )}
      {ticksEnabled && !!weekly?.sessionsPerWeek && (
        <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
          این هفته: {toPersianDigits(weekly.doneThisWeek)} از{" "}
          {toPersianDigits(weekly.sessionsPerWeek)} جلسه انجام شده
        </p>
      )}

      {ticksEnabled && hasQueryError(weeklyWorkout) && <p className="text-sm text-destructive">دریافت وضعیت جلسات ممکن نشد. <button className="underline" onClick={() => void weeklyWorkout.refetch()}>تلاش دوباره</button></p>}
      {showsRest && (
        <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
          امروز {today} است و در این برنامه تمرینی برای امروز ثبت نشده — روز استراحت.
        </p>
      )}
      {schedule && !waitingForWeek && !startsLater && !showsRest && shownSections.length === 0 && (
        <p className="rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">
          {weeklyWorkout.isLoading && todayOnly ? "در حال دریافت تمرین امروز…"
            : schedule.release === "daily" && athleteView ? "جلسه‌ها در روز تمرینشان نمایش داده می‌شوند."
            : "هنوز جلسه‌ای برای این هفته ثبت نشده است."}
        </p>
      )}
      {waitingForWeek && !startsLater && weekStart && (
        <p className="rounded-xl bg-muted px-3 py-2 text-sm text-muted-foreground">
          جلسه‌های این هفته از {formatPersianDate(parseIsoDate(weekStart))} به‌تدریج در دسترس قرار می‌گیرند.
        </p>
      )}

      {athleteView && isActivePlan && !todayOnly && (
        <OfflineGuideControls paths={[...new Set(
          (builderMode === "structured" ? structuredDaysToSections(allDays) : sections)
            .flatMap(section => section.rows.flatMap(row => {
              if (row.kind === "text") {
                return [findGuideForTextLine(row.text)?.imageUrl];
              }
              return row.moves.map(move => exerciseGuideForMove(move, row.technique === "normal" ? row : undefined).media.imageUrl);
            }))
            .map(publicGuidePath)
            .filter((path): path is string => path !== null)
        )].sort()} />
      )}
      {shownSections.map((section, index) => (
        <PlanSection
          key={section.sessionKey ?? index}
          trackingPlan={ticksEnabled && (builderMode === "text" || isScheduled(section)) ? planId : undefined}
          sectionIndex={index}
          planId={planId}
          textCoachMedia={textCoachMedia.data}
          section={section}
          isToday={today !== null && headingWeekday(section.heading) === today && isScheduled(section)}
          tick={tickFor(section)}
          collapsible={!!schedule && athleteView && !todayOnly}
          sessionDate={weekStart && dayOffset(section.heading) < 7 ? addWorkoutDays(weekStart, dayOffset(section.heading)) : undefined}
          logDate={schedule ? date : undefined}
        />
      ))}
      {schedule && todayOnly && (
        <Button asChild size="sm" variant="outline"><Link href="/workout">مشاهدهٔ برنامهٔ تمرینی</Link></Button>
      )}
      {ticksEnabled && weekly && (
        <Suspense fallback={null}><WorkoutNotificationTarget planId={planId} /></Suspense>
      )}
    </div>
  );
}

// A nutrition plan parses to meal blocks rather than day blocks, and has no
// day tick to offer, so the two kinds render through separate components.
// Dispatching here (rather than at each call site) keeps "render this plan's
// description" a single entry point.
export function PlanSections({
  planId,
  description,
  kind = "workout",
  isActivePlan = false,
  dayLogging = false,
  builderMode = "text",
  schedule,
  athleteView = false,
  todayOnly = false,
}: {
  planId: string;
  description: string | null;
  kind?: PlanKind;
  // Only the plan actually in effect marks a day as "today" or offers a
  // tick — pointing at today's block on a finished plan would suggest it's
  // still due, and logging a session against it would be meaningless.
  isActivePlan?: boolean;
  // Ticking is workout-only; workout_day_logs references workout_assignments.
  dayLogging?: boolean;
  // "structured" reads the plan from workout_plan_days / workout_plan_exercises
  // (or, for nutrition, nutrition_plan_meals / nutrition_plan_items) instead of
  // parsing `description`.
  builderMode?: "text" | "structured";
  schedule?: WorkoutSchedule | null;
  athleteView?: boolean;
  todayOnly?: boolean;
}) {
  if (kind === "nutrition") {
    // A plan built meal by meal reads from nutrition_plan_meals; every older
    // one is still just its description.
    return builderMode === "structured" ? (
      <StructuredNutritionSections planId={planId} />
    ) : (
      <NutritionPlanSections description={description} />
    );
  }

  return (
    <WorkoutPlanSections
      planId={planId}
      description={description}
      isActivePlan={isActivePlan}
      dayLogging={dayLogging}
      builderMode={builderMode}
      schedule={schedule}
      athleteView={athleteView}
      todayOnly={todayOnly}
    />
  );
}
