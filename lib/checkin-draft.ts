const PREFIX = "gymlic.checkin-draft.";

export type CheckinEffort = "light" | "balanced" | "hard";
export type CheckinDraft = { week: string; effort: CheckinEffort | null; note: string };

export function checkinDraftKey(userId: string, relationId: string) {
  return PREFIX + userId + "." + relationId;
}

export function readCheckinDraft(key: string): CheckinDraft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(key) ?? "null") as CheckinDraft | null;
    if (!draft || typeof draft.week !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(draft.week) || typeof draft.note !== "string") return null;
    if (draft.effort !== null && !["light", "balanced", "hard"].includes(draft.effort)) return null;
    return draft;
  } catch {
    return null;
  }
}

export function writeCheckinDraft(key: string, draft: CheckinDraft | null): boolean {
  try {
    if (draft && (draft.effort || draft.note)) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function clearCheckinDrafts() {
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // An unavailable store cannot be read in this session either.
  }
}
