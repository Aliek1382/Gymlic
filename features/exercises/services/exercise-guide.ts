import catalog from "./exercise-guide-catalog.json";

type Guide = (typeof catalog)[number];

function normalizeName(name: string) {
  return name.normalize("NFKC").toLowerCase()
    .replace(/[يى]/g, "ی").replace(/ك/g, "ک")
    .replace(/[\p{M}\p{P}\s\u200c\u200dـ]/gu, "");
}

const byName = new Map<string, Guide | null>();
for (const guide of catalog) {
  for (const alias of [guide.name, guide.nameEn, ...guide.aliases]) {
    const key = normalizeName(alias);
    const previous = byName.get(key);
    // A name shared by two variations is insufficient to identify a move.
    byName.set(key, previous === undefined || previous === guide ? guide : null);
  }
}

export function findExerciseGuide(name: string | null | undefined) {
  return name ? byName.get(normalizeName(name)) ?? null : null;
}

/** Preserve the written prescription, and resolve its explicit exercise name only. */
export function findGuideForTextLine(text: string) {
  const cleaned = text.replace(/^\s*\[[^\]]+\]\s*/, "");
  const timed = cleaned.match(/^(.+?)\s*(?:[—–:-]\s*)?(?:[0-9۰-۹٠-٩]+\s*(?:ست\s*)?[×xX]\s*)?[0-9۰-۹٠-٩]+\s*(?:ثانیه|دقیقه|seconds?|minutes?)$/iu);
  return findExerciseGuide(cleaned) ?? findExerciseGuide(timed?.[1]);
}

export function exerciseGuideForMove(
  move: { name: string; nameEn?: string | null },
  row?: { media?: { imageUrl: string | null; videoUrl: string | null } | null; instruction?: string | null }
) {
  const builtIn = findExerciseGuide(move.nameEn) ?? findExerciseGuide(move.name);
  const imageUrl = row?.media?.imageUrl || builtIn?.imageUrl || null;
  const videoUrl = row?.media?.videoUrl || builtIn?.videoUrl || null;
  return { media: { imageUrl, videoUrl }, description: row?.instruction?.trim() || builtIn?.description };
}
