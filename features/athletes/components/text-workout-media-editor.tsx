"use client";

import { useState } from "react";
import { CoachMediaEditor } from "@/features/exercises/components/coach-media-editor";
import { findGuideForTextLine } from "@/features/exercises/services/exercise-guide";
import { textGuideName, textGuidePath, useTextCoachMedia } from "@/features/exercises/services/coach-exercise-media";
import { parsePlanDescription } from "../utils/workout-plan-parse";

export function TextWorkoutMediaEditor({ planId, description }: { planId: string; description: string | null }) {
  const media = useTextCoachMedia(planId);
  const [selected, setSelected] = useState("");
  const moveNames = new Set(parsePlanDescription(description).flatMap((section) => section.rows.flatMap((row) => {
    if (row.kind === "exercise") return row.moves.map((move) => textGuideName(move.name));
    const guide = findGuideForTextLine(row.text);
    return guide ? [textGuideName(guide.name)] : [];
  })));
  const savedNames = Object.keys(media.data ?? {});
  const names = [...new Set([...moveNames, ...savedNames])].filter((name) => name.length <= 255);
  if (names.length === 0) return null;

  const name = names.includes(selected) ? selected : names[0];
  return <div className="space-y-2 rounded-lg border p-3">
    <label className="block space-y-1 text-sm font-medium">
      حرکت برای آموزش اختصاصی
      <select value={name} onChange={(event) => setSelected(event.target.value)}
        className="block w-full rounded-lg border bg-background p-2 text-sm">
        {names.map((move) => <option key={move} value={move}>{move}{!moveNames.has(move) && " (در متن فعلی نیست)"}</option>)}
      </select>
    </label>
    <CoachMediaEditor key={name} name={name} path={textGuidePath(planId, name)}
      slots={media.data?.[name] ?? []} onChange={() => { void media.refetch(); }} />
  </div>;
}
