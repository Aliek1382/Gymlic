"use client";

import { WorkoutReminder } from "@/features/athletes/components/workout-reminder";
import { useAthleteDashboard } from "../../hooks/use-athlete-dashboard";

export function AthleteWorkoutReminder({ athleteId }: { athleteId: string }) {
  const { data } = useAthleteDashboard(athleteId);
  const plan = data?.todaysWorkout;
  if (!plan || plan.invoice) return null;

  return <WorkoutReminder userId={athleteId} planId={plan.id} compact />;
}
