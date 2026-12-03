"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/persian";
import { useBrowserOnline } from "@/lib/use-browser-online";
import { isViewAsTab } from "@/lib/view-as";
import { hasOfflineGuide, removeGuideImages, saveGuideImages } from "../services/offline-guides";

export function OfflineGuideControls({ paths }: { paths: string[] }) {
  const online = useBrowserOnline();
  const [busy, setBusy] = useState(false);
  const saved = useQuery({
    queryKey: ["offline-guide-images", paths],
    queryFn: async () => (await Promise.all(paths.map(hasOfflineGuide))).filter(Boolean).length,
    meta: { persist: false },
    enabled: paths.length > 0,
  });
  if (!paths.length || isViewAsTab()) return null;

  async function change(remove: boolean) {
    setBusy(true);
    try {
      if (remove) {
        await removeGuideImages(paths);
      } else {
        const count = await saveGuideImages(paths);
        if (count < paths.length) toast.error("بعضی تصویرها ذخیره نشدند. پس از اتصال دوباره تلاش کنید.");
      }
      await saved.refetch();
    } catch {
      toast.error("دسترسی به فضای ذخیرهٔ این مرورگر ممکن نشد.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm">
    <Button size="sm" variant="outline" disabled={!online || busy || saved.data === paths.length}
      onClick={() => void change(false)}>
      <Download /> ذخیرهٔ تصاویر آموزشی آفلاین
    </Button>
    <p role="status" className="text-muted-foreground">
      {formatNumber(saved.data ?? 0)} از {formatNumber(paths.length)} تصویر روی این دستگاه
    </p>
    {!!saved.data && <Button size="sm" variant="ghost" disabled={busy}
      onClick={() => void change(true)}>پاک کردن تصاویر ذخیره‌شده</Button>}
  </div>;
}
