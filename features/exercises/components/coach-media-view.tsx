"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useBrowserOnline } from "@/lib/use-browser-online";
import { loadCoachMedia, type CoachGuide, type CoachMediaSlot } from "../services/coach-exercise-media";

function PrivateMedia({ path, slot, name }: { path: string; slot: CoachMediaSlot; name: string }) {
  const [requested, setRequested] = useState(slot === "image");
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ url: string } | "error" | null>(null);
  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    let localUrl: string | undefined;
    void loadCoachMedia(`${path}/${slot}`, controller.signal).then((url) => {
      if (controller.signal.aborted) URL.revokeObjectURL(url);
      else {
        localUrl = url;
        setState({ url });
      }
    }).catch(() => { if (!controller.signal.aborted) setState("error"); });
    return () => {
      controller.abort();
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [path, slot, requested, attempt]);

  if (!requested) return <Button type="button" variant="secondary" onClick={() => setRequested(true)}>پخش ویدئوی مربی</Button>;
  if (state === "error") return <div className="flex flex-wrap items-center gap-2 text-sm">
    <p role="alert">رسانه دریافت نشد.</p>
    <Button type="button" size="sm" variant="outline" onClick={() => { setState(null); setAttempt(attempt + 1); }}>تلاش دوباره</Button>
  </div>;
  if (!state) return <p role="status" className="text-sm text-muted-foreground">در حال دریافت رسانهٔ مربی…</p>;
  if (slot === "video") return <video src={state.url} controls playsInline autoPlay aria-label={`ویدئوی مربی برای ${name}`}
    className="mx-auto max-h-80 w-full rounded-xl bg-black" />;
  // eslint-disable-next-line @next/next/no-img-element -- this is a private authenticated blob
  return <img src={state.url} alt={`تصویر مربی برای ${name}`} className="mx-auto max-h-80 rounded-xl object-contain" />;
}

export function CoachMediaView({ guide, name }: { guide: CoachGuide; name: string }) {
  const online = useBrowserOnline();
  if (!online) return <p className="text-sm text-muted-foreground">برای دیدن آموزش مربی به اینترنت وصل شوید.</p>;
  return <div className="space-y-3">
    {guide.slots.includes("video") && <PrivateMedia key={`${guide.path}/video`} path={guide.path} slot="video" name={name} />}
    {guide.slots.includes("image") && <PrivateMedia key={`${guide.path}/image`} path={guide.path} slot="image" name={name} />}
  </div>;
}
