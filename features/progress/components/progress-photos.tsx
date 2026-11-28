"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, getApiBaseUrl, getToken } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";

type Kind = "before" | "after";
type Photo = { photo_kind: Kind; updated_at: string; size_bytes: number };

function PhotoImage({ basePath, kind, updatedAt }: { basePath: string; kind: Kind; updatedAt: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setUrl(null);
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
        if (!controller.signal.aborted) toast.error("دریافت عکس پیشرفت ناموفق بود.");
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [basePath, kind, updatedAt]);

  return url ? (
    // The authenticated API returns a temporary local blob URL.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={kind === "before" ? "عکس شروع" : "عکس بعد"} className="h-64 w-full rounded-xl bg-muted object-contain" />
  ) : <div className="flex h-64 items-center justify-center rounded-xl bg-muted text-sm">در حال دریافت عکس...</div>;
}

export function ProgressPhotos({ athleteId, canEdit, admin = false }: { athleteId: string; canEdit: boolean; admin?: boolean }) {
  const basePath = `${admin ? "/admin" : ""}/athletes/${athleteId}/progress-photos`;
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const queryKey = ["progress", "photos", athleteId, admin];
  const photos = useQuery({
    queryKey,
    queryFn: () => api.get<{ items: Photo[] }>(basePath),
  });

  async function upload(kind: Kind, file: File) {
    if (file.size > 4 * 1024 * 1024) {
      toast.error("حجم عکس باید حداکثر ۴ مگابایت باشد.");
      return;
    }
    setBusy(true);
    try {
      await api.upload(`${basePath}/${kind}`, file);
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
                {photo ? <PhotoImage basePath={basePath} kind={kind} updatedAt={photo.updated_at} /> : (
                  <div className="flex h-40 items-center justify-center rounded-xl bg-muted text-sm text-muted-foreground">هنوز عکسی ثبت نشده است.</div>
                )}
                {photo && admin && <p className="text-sm text-muted-foreground">حجم ذخیره‌شده: {Math.ceil(photo.size_bytes / 1024).toLocaleString("fa-IR")} کیلوبایت</p>}
                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    {!admin && <label className="inline-flex cursor-pointer items-center rounded-md border px-3 py-2 text-sm">
                      {photo ? "تغییر عکس" : "انتخاب عکس"}
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void upload(kind, file);
                        }} />
                    </label>}
                    {photo && admin && <Button variant="outline" size="sm" disabled={busy} onClick={() => void compress(kind)}>کاهش حجم</Button>}
                    {photo && <Button variant="outline" size="sm" disabled={busy} onClick={() => void remove(kind)}>حذف عکس</Button>}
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
