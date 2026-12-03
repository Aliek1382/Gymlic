"use client";

import { queryOptions, useQuery } from "@tanstack/react-query";

import { listMyPlans } from "../services/athlete-service";
import type { PlanKind } from "../types/athlete-types";

export function myPlansOptions(kind: PlanKind) {
  return queryOptions({
    queryKey: ["athletes", "my-plans", kind],
    queryFn: () => listMyPlans(kind),
    staleTime: kind === "workout" ? 0 : 60_000,
    refetchOnWindowFocus: kind === "workout",
  });
}

export function useMyPlans(kind: PlanKind) {
  return useQuery(myPlansOptions(kind));
}
