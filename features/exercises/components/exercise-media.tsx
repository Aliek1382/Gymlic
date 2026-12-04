"use client";

import { useEffect, useState } from "react";
import { ExternalLink, PlayCircle } from "lucide-react";
import type { CoachGuide } from "../services/coach-exercise-media";
import { CoachMediaView } from "./coach-media-view";

import { useBrowserOnline } from "@/lib/use-browser-online";
import { hasOfflineGuide, publicGuidePath, guideCreditsPath } from "../services/offline-guides";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface ExerciseMedia {
  imageUrl: string | null;
  videoUrl: string | null;
}

/**
 * Where a video link can be shown in-page: an uploaded file plays in a
 * <video>; an Aparat or YouTube page becomes that site's embed player;
 * anything else is just a link out.
 */
export function videoEmbed(url: string): { kind: "file" | "iframe" | "link"; src: string } {
  if (/\.(mp4|webm)(\?.*)?$/i.test(url)) return { kind: "file", src: url };
  const aparat = /aparat\.com\/v\/([A-Za-z0-9]+)/i.exec(url);
  if (aparat) return { kind: "iframe", src: `https://www.aparat.com/video/video/embed/videohash/${aparat[1]}/vt/frame` };
  const youtube = /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,})/i.exec(url);
  if (youtube) return { kind: "iframe", src: `https://www.youtube.com/embed/${youtube[1]}` };
  return { kind: "link", src: url };
}

export function hasExerciseMedia(media: Partial<ExerciseMedia> | null | undefined): boolean {
  return !!(media?.imageUrl || media?.videoUrl);
}

/** The image and video of one exercise, stacked. */
export function ExerciseMediaView({ media, name }: { media: ExerciseMedia; name: string }) {
  const credits = guideCreditsPath(media.imageUrl);
  const video = media.videoUrl ? videoEmbed(media.videoUrl) : null;
  const demo = /^\/exercise-guides\/video-v1\/[a-z0-9-]+\.mp4$/.test(media.videoUrl ?? "");
  return (
    <div className="space-y-3">
      {video?.kind === "file" && (
        <div className="space-y-1">
          {demo && <p className="text-sm font-medium">کلیپ تصویری مرحله‌به‌مرحله</p>}
          <video
            src={video.src}
            aria-label={`ویدئوی آموزش ${name}`}
            poster={demo ? media.imageUrl ?? undefined : undefined}
            controls
            playsInline
            preload={demo ? "none" : "metadata"}
            className={demo ? "aspect-[4/3] w-full rounded-xl bg-black object-contain" : "w-full rounded-xl bg-black"}
          />
          {demo && (
            <a href="/exercise-guides/video-v1/credits.html" target="_blank" rel="noopener noreferrer"
              className="inline-block text-xs text-muted-foreground underline underline-offset-2">
              منبع و مجوز ویدئو
            </a>
          )}
        </div>
      )}
      {video?.kind === "iframe" && (
        <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
          <iframe
            src={video.src}
            title={`ویدیوی ${name}`}
            className="size-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
      )}
      {media.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- static export: no image optimizer, and GIFs must animate
        <img src={media.imageUrl} alt={name} className="mx-auto max-h-80 rounded-xl object-contain" loading="lazy" />
      )}
      {credits && (
        <a href={credits} target="_blank" rel="noopener noreferrer"
          className="inline-block text-xs text-muted-foreground underline underline-offset-2">
          منبع و مجوز تصویر
        </a>
      )}
      {video?.kind === "link" && (
        <Button variant="outline" asChild>
          <a href={video.src} target="_blank" rel="noopener noreferrer">
            <ExternalLink />
            دیدن ویدیوی آموزشی
          </a>
        </Button>
      )}
    </div>
  );
}

function AvailableGuide({ media, name }: { media: ExerciseMedia; name: string }) {
  const online = useBrowserOnline();
  const path = publicGuidePath(media.imageUrl);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  useEffect(() => {
    if (online || !path) return;
    let active = true;
    void hasOfflineGuide(path).then(saved => { if (active && saved) setSavedPath(path); }).catch(() => undefined);
    return () => { active = false; };
  }, [path, online]);

  if (online) return <ExerciseMediaView media={media} name={name} />;
  return <div className="space-y-2">
    {savedPath && savedPath === path
      ? <>
        {/* eslint-disable-next-line @next/next/no-img-element -- same-origin saved WebP */}
        <img src={savedPath} alt={name} className="mx-auto max-h-80 rounded-xl object-contain" />
        <p className="text-xs text-muted-foreground">Workout Guide، اثر Bryl Lim و مشارکت‌کنندگان · CC BY-SA 4.0</p>
        <a href={guideCreditsPath(savedPath) ?? undefined} target="_blank" rel="noopener noreferrer" className="text-xs underline">منبع و مجوز تصویر</a>
      </>
      : media.imageUrl && <p className="text-sm text-muted-foreground">تصویر این حرکت برای آفلاین ذخیره نشده است.</p>}
    {media.videoUrl && <p className="text-sm text-muted-foreground">پخش ویدئو به اینترنت نیاز دارد.</p>}
  </div>;
}

/** A small "how to do it" button next to an exercise's name; nothing when it has no media. */
export function ExerciseMediaButton({
  name,
  media,
  description,
  coachGuide,
}: {
  name: string;
  media: Partial<ExerciseMedia> | null | undefined;
  description?: string | null;
  coachGuide?: CoachGuide;
}) {
  const [open, setOpen] = useState(false);
  const hasCoach = !!coachGuide?.slots.length;
  const hasPublic = hasExerciseMedia(media);
  if (!description?.trim() && !hasPublic && !hasCoach) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center min-h-8 gap-1 rounded-md bg-primary/10 px-2 text-xs font-medium text-primary hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={`آموزش ${name}`}
      >
        <PlayCircle className="size-3.5" />
        آموزش
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{name}</DialogTitle>
            <DialogDescription className="whitespace-pre-line">{description?.trim() || "راهنمای اجرای حرکت"}</DialogDescription>
          </DialogHeader>
          {open && hasCoach && coachGuide && <section className="space-y-2">
            <h3 className="text-sm font-semibold">آموزش مربی</h3>
            <CoachMediaView guide={coachGuide} name={name} />
          </section>}
          {open && hasPublic && <section className="space-y-2">
            {hasCoach && <h3 className="text-sm font-semibold">آموزش جیم‌لیک</h3>}
            <AvailableGuide media={{ imageUrl: media?.imageUrl ?? null, videoUrl: media?.videoUrl ?? null }} name={name} />
          </section>}
        </DialogContent>
      </Dialog>
    </>
  );
}
