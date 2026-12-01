import type { ParsedSection } from "@/features/athletes/utils/workout-plan-parse";
import { headingWeekday } from "@/features/athletes/utils/workout-plan-weekday";

type Session = {
  section: ParsedSection;
  index: number;
  done: boolean;
  weekday: ReturnType<typeof headingWeekday>;
};

export type WorkoutFocus =
  | { state: "today" | "done" | "next"; session: Session }
  | { state: "rest" | "unscheduled" | "week-done"; session?: never };

export function selectWorkoutSession(
  sections: ParsedSection[],
  scheduledKeys: string[],
  doneKeys: Record<string, string>,
  today: ReturnType<typeof headingWeekday>
): WorkoutFocus {
  const keys = new Set(scheduledKeys);
  const sessions = sections.flatMap((section, index): Session[] => {
    const key = section.sessionKey ?? section.heading;
    if (!key || !keys.delete(key)) return [];
    return [{
      section,
      index,
      done: Object.prototype.hasOwnProperty.call(doneKeys, key),
      weekday: headingWeekday(section.heading),
    }];
  });
  const matches = today ? sessions.filter(session => session.weekday === today) : [];
  const scheduledToday = matches.find(session => !session.done) ?? matches[0];
  if (scheduledToday) return { state: scheduledToday.done ? "done" : "today", session: scheduledToday };
  if (sessions.length === 0) return { state: "unscheduled" };

  const withoutWeekday = sessions.filter(session => session.weekday === null);
  const next = withoutWeekday.find(session => !session.done);
  if (next) return { state: "next", session: next };
  if (sessions.every(session => session.done)) return { state: "week-done" };
  return withoutWeekday.length || !today ? { state: "unscheduled" } : { state: "rest" };
}
