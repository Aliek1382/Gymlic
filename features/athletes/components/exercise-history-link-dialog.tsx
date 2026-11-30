"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";

type Choice = { id: string; name: string; muscle_group: string };
export type LegacyExercise = { key: string; name: string; current?: { id: string; name: string } };

export function ExerciseHistoryLinkDialog({ athleteId, exercise, close }: {
  athleteId: string;
  exercise: LegacyExercise;
  close: () => void;
}) {
  const [query, setQuery] = useState(exercise.name);
  const [search, setSearch] = useState(exercise.name);
  const [choice, setChoice] = useState<Choice>();
  const cache = useQueryClient();
  const path = `/athletes/${athleteId}/exercise-history-links`;
  const candidates = useQuery({
    queryKey: ["exercise-link-candidates", athleteId, search],
    queryFn: () => api.get<{ items: Choice[] }>(`${path}?q=${encodeURIComponent(search)}`),
  });
  const save = useMutation({
    mutationFn: (id: string | null) => api.put(path, { legacy_key: exercise.key, exercise_id: id }),
    onSuccess: async (_, id) => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["exercise-logs", athleteId] }),
        cache.invalidateQueries({ queryKey: ["progress", "goals", athleteId] }),
      ]);
      toast.success(id ? "سابقهٔ حرکت متصل شد." : "اتصال سابقه برداشته شد.");
      close();
    },
    onError: error => toast.error(getErrorMessage(error, "تنظیم اتصال ذخیره نشد.")),
  });

  return <Dialog open onOpenChange={open => { if (!open && !save.isPending) close(); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>اتصال سابقهٔ «{exercise.name}»</DialogTitle>
        <DialogDescription>حرکت معادل را از کتابخانه انتخاب کنید تا ست‌ها، رکوردها و هدف آن با هم نمایش داده شوند.</DialogDescription>
      </DialogHeader>
      {exercise.current && <p className="text-sm">اتصال فعلی · {exercise.current.name}</p>}
      <form className="flex items-center gap-2" onSubmit={event => {
        event.preventDefault();
        setChoice(undefined);
        setSearch(query.trim());
      }}>
        <Input aria-label="جست‌وجو در کتابخانهٔ حرکات" value={query} maxLength={100} onChange={event => setQuery(event.target.value)} />
        <Button type="submit" variant="outline">جست‌وجو</Button>
      </form>
      {candidates.isPending && <p className="text-sm">در حال جست‌وجو…</p>}
      {candidates.isError && <p className="text-sm text-destructive">جست‌وجو انجام نشد.</p>}
      {candidates.data && !candidates.data.items.length && <p className="text-sm text-muted-foreground">حرکتی پیدا نشد. نام کوتاه‌تری جست‌وجو کنید.</p>}
      <fieldset disabled={save.isPending} className="max-h-56 space-y-1 overflow-y-auto">
        <legend className="sr-only">حرکت معادل</legend>
        {candidates.data?.items.map(item => <label key={item.id} className="flex items-start gap-2 rounded-md border p-2 text-sm">
          <input type="radio" name="exercise-match" checked={choice?.id === item.id} onChange={() => setChoice(item)} />
          <span>{item.name}<span className="text-muted-foreground"> · {item.muscle_group}</span></span>
        </label>)}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!choice || save.isPending} onClick={() => { if (choice) save.mutate(choice.id); }}>اتصال سابقه</Button>
        {exercise.current && <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate(null)}>برداشتن اتصال</Button>}
      </div>
    </DialogContent>
  </Dialog>;
}
