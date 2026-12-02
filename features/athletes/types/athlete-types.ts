export interface AthleteSummary {
  id: string;
  name: string;
  // Shown on the printable plan sheet's athlete card (as an age) and avatar.
  birthDate: string | null;
  avatarUrl: string | null;
  joinedAt: string;
  workoutPlanCount: number;
  nutritionPlanCount: number;
}

export interface AthleteProfile {
  id: string;
  name: string;
  birthDate: string | null;
  avatarUrl: string | null;
  phone: string | null;
  joinedAt: string;
  note: string | null;
  // The athlete's nutrition target — all null until they (or their trainer)
  // set it. The three percentages are all set, adding up to 100, or all null.
  dailyCalorieGoal: number | null;
  proteinPercent: number | null;
  carbsPercent: number | null;
  fatPercent: number | null;
}

export interface PendingAthleteInvite {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  heightCm: number | null;
  weightKg: number | null;
  createdAt: string;
  expiresAt: string;
  expiresAtEpoch?: number;
  workoutPlanCount: number;
  nutritionPlanCount: number;
}

export type PlanKind = "workout" | "nutrition";

// One "I trained today" tick. `dayKey` is the plan section heading the tick
// belongs to and `completedOn` the local date it was made, so a weekly plan's
// ticks clear when the week rolls over instead of sticking permanently.
export interface WorkoutDayLog {
  id: string;
  assignmentId: string;
  dayKey: string;
  completedOn: string;
}

export type PlanTarget = { athleteId: string } | { invitationId: string };

export interface PlanTemplate {
  id: string;
  title: string;
  description: string | null;
  createdAt: string;
  // "structured" templates carry days/exercises or meals/foods, "text" ones
  // only a title and description.
  builderMode: "text" | "structured";
}

// One message in the back-and-forth on an assigned plan — a trainer and
// athlete telling each other things like "برنامه این هفته خیلی سخته" or
// "این حرکت برام درد داشت".
export interface PlanComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl: string | null;
  body: string;
  createdAt: string;
}

// The club a trainer works at, when they belong to one — athletes they
// invite are registered as members of it as well.
export interface TrainerClub {
  id: string;
  name: string;
}
