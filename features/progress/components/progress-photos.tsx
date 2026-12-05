"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, getApiBaseUrl, getToken } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { isAndroidApp } from "@/lib/native-session";

type Kind = "before" | "after";
type Photo = { photo_kind: Kind; updated_at: string; size_bytes: number };

function PhotoImage({ basePath, kind, updatedAt }: { basePath: string; kind: Kind; updatedAt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const preview = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!preview.current) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    }, { rootMargin: "160px" });
    observer.observe(preview.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setUrl(null);
    setFailed(false);
    fetch(`${getApiBaseUrl()}${basePath}/${kind}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
      signal: controller.signal,
      cache: "no-store",
    })
      .then((response) => {
        if (!response.ok) throw new Error("دریافت عکس ناموفق بود.");
        return response.blob();
      })
      .then((blob) => {
        if (!controller.signal.aborted) {
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [basePath, kind, updatedAt, visible, attempt]);

  return url ? (
    // The authenticated API returns a temporary local blob URL.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={kind === "before" ? "عکس شروع" : "عکس بعد"} className="h-64 w-full rounded-xl bg-muted object-contain" />
  ) : <div ref={preview} className="flex h-64 items-center justify-center rounded-xl bg-muted text-sm">
    {failed ? <Button type="button" variant="outline" onClick={() => setAttempt(value => value + 1)}>
      دریافت دوبارهٔ عکس
    </Button> : "در حال دریافت عکس..."}
  </div>;
}

export function ProgressPhotos({ athleteId, canEdit, admin = false }: { athleteId: string; canEdit: boolean; admin?: boolean }) {
  const basePath = `${admin ? "/admin" : ""}/athletes/${athleteId}/progress-photos`;
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [candidate, setCandidate] = useState<{ file: File; kind: Kind; preview: string } | null>(null);
  const native = isAndroidApp();
  const queryKey = ["progress", "photos", athleteId, admin];
  const photos = useQuery({
    queryKey,
    queryFn: () => api.get<{ items: Photo[] }>(basePath),
    meta: { persist: false },
  });

  useEffect(() => () => {
    if (candidate) URL.revokeObjectURL(candidate.preview);
  }, [candidate]);

  async function pick(kind: Kind, source: "camera" | "gallery") {
    setBusy(true);
    try {
      const { selectAndroidProgressPhoto } = await import("../services/android-progress-photo");
      const file = await selectAndroidProgressPhoto(source);
      if (!file) return;
      if (file.size > 4 * 1024 * 1024) throw new Error("حجم عکس باید حداکثر ۴ مگابایت باشد.");
      setCandidate({ file, kind, preview: URL.createObjectURL(file) });
    } catch (error) {
      toast.error(getErrorMessage(error, "انتخاب عکس انجام نشد."));
    } finally {
      setBusy(false);
    }
  }

  async function upload(kind: Kind, file: File) {
    if (file.size > 4 * 1024 * 1024) {
      toast.error("حجم عکس باید حداکثر ۴ مگابایت باشد.");
      return;
    }
    setBusy(true);
    try {
      await api.upload(`${basePath}/${kind}`, file);
      setCandidate(null);
      await queryClient.invalidateQueries({ queryKey });
      toast.success("عکس ذخیره شد.");
    } catch (error) {
      toast.error(getErrorMessage(error, "عملیات انجام نشد. دوباره تلاش کنید."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(kind: Kind) {
    if (!window.confirm("این عکس حذف شود؟")) return;
    setBusy(true);
    try {
      await api.delete(`${basePath}/${kind}`);
      await queryClient.invalidateQueries({ queryKey });
      toast.success("عکس حذف شد.");
    } catch (error) {
      toast.error(getErrorMessage(error, "عملیات انجام نشد. دوباره تلاش کنید."));
    } finally {
      setBusy(false);
    }
  }

  async function compress(kind: Kind) {
    if (!window.confirm("کیفیت عکس کاهش می‌یابد. فشرده‌سازی انجام شود؟")) return;
    setBusy(true);
    try {
      await api.post(`${basePath}/${kind}/compress`);
      await queryClient.invalidateQueries({ queryKey });
      toast.success("حجم عکس کاهش یافت.");
    } catch (error) {
      toast.error(getErrorMessage(error, "فشرده‌سازی انجام نشد."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="font-semibold">عکس‌های پیشرفت</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          عکس شروع و عکس بعدی را ثبت کنید. مربی مرتبط و مدیر کل می‌توانند آن‌ها را ببینند. هر عکس حداکثر ۴ مگابایت، با فرمت JPEG، PNG یا WebP باشد.
        </p>
      </div>
      {photos.isError ? (
        <p className="text-sm text-destructive">دریافت عکس‌ها با خطا مواجه شد.</p>
      ) : photos.isLoading ? (
        <p className="text-sm text-muted-foreground">در حال دریافت عکس‌ها...</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {(["before", "after"] as const).map((kind) => {
            const photo = photos.data?.items.find((item) => item.photo_kind === kind);
            return (
              <div key={kind} className="space-y-3 rounded-xl border p-4">
                <h3 className="text-sm font-medium">{kind === "before" ? "عکس شروع" : "عکس بعد"}</h3>
                {candidate?.kind === kind ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={candidate.preview} alt="پیش‌نمایش عکس انتخاب‌شده" className="h-64 w-full rounded-xl bg-muted object-contain" />
                ) : photo ? <PhotoImage basePath={basePath} kind={kind} updatedAt={photo.updated_at} /> : (
                  <div className="flex h-40 items-center justify-center rounded-xl bg-muted text-sm text-muted-foreground">هنوز عکسی ثبت نشده است.</div>
                )}
                {photo && admin && <p className="text-sm text-muted-foreground">حجم ذخیره‌شده: {Math.ceil(photo.size_bytes / 1024).toLocaleString("fa-IR")} کیلوبایت</p>}
                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    {!admin && native && (candidate?.kind === kind ? <>
                      <Button type="button" size="sm" disabled={busy} onClick={() => void upload(kind, candidate.file)}>ارسال عکس</Button>
                      <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setCandidate(null)}>انصراف</Button>
                    </> : <>
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void pick(kind, "camera")}>دوربین</Button>
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void pick(kind, "gallery")}>گالری</Button>
                    </>)}
                    {!admin && !native && <label className="inline-flex cursor-pointer items-center rounded-md border px-3 py-2 text-sm">
                      {photo ? "تغییر عکس" : "انتخاب عکس"}
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void upload(kind, file);
                        }} />
                    </label>}
                    {photo && admin && <Button variant="outline" size="sm" disabled={busy} onClick={() => void compress(kind)}>کاهش حجم</Button>}
                    {photo && candidate?.kind !== kind && <Button variant="outline" size="sm" disabled={busy} onClick={() => void remove(kind)}>حذف عکس</Button>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
