"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import type { CoachMediaSlot } from "../services/coach-exercise-media";
import { MAX_COACH_UPLOAD, prepareCoachVideo } from "../services/prepare-coach-video";
import { prepareCoachImage } from "../services/prepare-coach-image";
import { CoachMediaView } from "./coach-media-view";

const slotLabels = { image: "تصویر", video: "ویدئو" } as const;

export function CoachMediaEditor({ name, path, slots, onChange, placement = "plan" }: {
  name: string;
  path: string;
  slots: CoachMediaSlot[];
  onChange: () => void;
  placement?: "plan" | "library" | "text";
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<CoachMediaSlot | null>(null);
  const [previewVersion, setPreviewVersion] = useState(0);
  const current = useRef(false);

  async function upload(slot: CoachMediaSlot, file?: File) {
    if (!file || current.current) return;
    if (file.size > MAX_COACH_UPLOAD) {
      toast.error("حجم فایل باید حداکثر ۲۰ مگابایت باشد.");
      return;
    }
    current.current = true;
    setBusy("آماده‌سازی فایل…");
    try {
      const hostLimit = api.get<{ upload_bytes: number }>("/coach-exercise-media/capabilities").then((value) => value.upload_bytes);
      const uploadFile = slot === "video"
        ? await prepareCoachVideo(file, hostLimit, () => setBusy("در حال فشرده‌سازی ویدئو… این پنجره را باز نگه دارید."))
        : await prepareCoachImage(file, hostLimit);
      setBusy("در حال ارسال فایل…");
      await api.upload(`${path}/${slot}`, uploadFile);
      setPreviewVersion((version) => version + 1);
      onChange();
      toast.success(`${slotLabels[slot]} ثبت شد.`);
    } catch (error) {
      toast.error(getErrorMessage(error, "ذخیره فایل انجام نشد."));
    } finally {
      current.current = false;
      setBusy(null);
    }
  }

  return <>
    <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)} aria-label={`آموزش اختصاصی ${name}`}>
      آموزش اختصاصی{slots.length > 0 && <span className="text-primary" aria-label="ثبت شده">✓</span>}
    </Button>
    <Dialog open={open} onOpenChange={(next) => { if (!current.current) setOpen(next); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>آموزش اختصاصی {name}</DialogTitle>
          <DialogDescription>
            {placement === "library"
              ? "در برنامه‌های ساختاریافته‌ای که این حرکت را دارند نمایش داده می‌شود."
              : "شاگرد این فایل‌ها را در راهنمای حرکتِ همین برنامه می‌بیند."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {(["image", "video"] as const).map((slot) => (
            <div key={slot} className="rounded-lg border p-3">
              <label className="block text-sm font-medium">
                {slots.includes(slot) ? `جایگزینی ${slotLabels[slot]}` : `ثبت ${slotLabels[slot]}`}
                <input
                  className="mt-2 block w-full text-xs"
                  type="file"
                  accept={slot === "image" ? "image/jpeg,image/png,image/webp" : "video/mp4,video/webm,video/quicktime,.mov"}
                  disabled={!!busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    void upload(slot, file);
                  }}
                />
              </label>
              <p className="mt-2 text-xs text-muted-foreground">
                {slot === "image" ? "JPEG، PNG، WebP تا ۲۰ مگابایت" : "تا ۲۰ مگابایت و ۳۰ ثانیه"}
              </p>
              {slots.includes(slot) && <Button type="button" size="sm" variant="ghost" disabled={!!busy} onClick={() => setRemoving(slot)}>
                حذف {slotLabels[slot]}
              </Button>}
            </div>
          ))}
          {busy && <p role="status" className="text-sm">{busy}</p>}
          {open && slots.length > 0 && <CoachMediaView key={previewVersion} guide={{ path, slots }} name={name} />}
        </div>
      </DialogContent>
    </Dialog>
    <ConfirmDialog open={!!removing} onOpenChange={(next) => { if (!next) setRemoving(null); }}
      title={removing ? `حذف ${slotLabels[removing]}` : "حذف فایل"}
      description="این فایل از آموزش اختصاصی حرکت حذف می‌شود."
      confirmLabel="حذف فایل"
      errorMessage="حذف فایل انجام نشد."
      onConfirm={async () => {
        if (!removing) return;
        await api.delete(`${path}/${removing}`);
        setPreviewVersion((version) => version + 1);
        onChange();
      }}
    />
  </>;
}
