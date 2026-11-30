"use client";

import { useEffect, useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Eye, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { getErrorMessage } from "@/lib/get-error-message";
import { ArticleView, fetchLearningImage, PrivateImage } from "./article-view";
import { audiences, categories, usedImageIds, type Article, type Asset, type Category, type Feed } from "./model";
import { insertLearningBlock, RichEditor, useLearningEditor } from "./rich-editor";
import { SeoPanel } from "./seo-panel";

const base = "/admin/learning";

export function AdminLearning() {
  const [id, setId] = useState<string>();
  const cache = useQueryClient();
  const create = useMutation({
    mutationFn: () => api.post<{ id: string }>(base),
    onSuccess: result => {
      void cache.invalidateQueries({ queryKey: ["learning-admin-feed"] });
      setId(result.id);
    },
    onError: error => toast.error(getErrorMessage(error, "ساخت پیش‌نویس انجام نشد.")),
  });

  if (id) return <EditorLoader key={id} id={id} back={() => setId(undefined)} />;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-bold">آموزش و نکته</h1>
      <Button onClick={() => create.mutate()} disabled={create.isPending}><Plus />آموزش جدید</Button>
    </div>
    <AdminFeed edit={setId} />
  </div>;
}

function AdminFeed({ edit }: { edit: (id: string) => void }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const items = useQuery({
    queryKey: ["learning-admin-feed", search, status, category, page],
    queryFn: () => api.get<Feed>(`${base}?${new URLSearchParams({ q: search, status, category, page: String(page) })}`),
    meta: { persist: false },
    staleTime: 0,
  });

  return <Card className="gap-3 p-4">
    <div className="flex flex-wrap items-center gap-2">
      <Input aria-label="جست‌وجوی آموزش‌ها" placeholder="جست‌وجو در عنوان و خلاصه" value={search}
        onChange={event => { setSearch(event.target.value); setPage(1); }} className="sm:max-w-64" />
      <select aria-label="موضوع" value={category} className="rounded-md border bg-background p-2 text-sm"
        onChange={event => { setCategory(event.target.value); setPage(1); }}>
        <option value="">همهٔ موضوع‌ها</option>
        {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <select aria-label="وضعیت انتشار" value={status} className="rounded-md border bg-background p-2 text-sm"
        onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="">همهٔ وضعیت‌ها</option>
        <option value="published">منتشرشده</option>
        <option value="draft">پیش‌نویس</option>
      </select>
    </div>
    {items.isError ? <p className="text-sm text-destructive">دریافت آموزش‌ها انجام نشد.</p>
      : items.isPending ? <p className="text-sm">در حال دریافت آموزش‌ها…</p>
        : !items.data.available ? <p className="text-sm">به‌روزرسانی «آموزش و نکته» را در پنل به‌روزرسانی دیتابیس اجرا کنید.</p>
          : !items.data.items.length ? <p className="text-sm text-muted-foreground">آموزشی پیدا نشد.</p>
            : items.data.items.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <div>
                <p className="font-medium">{item.title}</p>
                <p className="text-xs text-muted-foreground">
                  {categories[item.category]} · {item.published_at ? "منتشرشده" : "پیش‌نویس"} · {audiences.filter(a => a.bit & item.audiences).map(a => a.label).join("، ")}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => edit(item.id)}>باز کردن</Button>
            </div>)}
    <div className="flex gap-2">
      {page > 1 && <Button variant="outline" size="sm" onClick={() => setPage(page - 1)}>صفحهٔ قبل</Button>}
      {items.data?.more && <Button variant="outline" size="sm" onClick={() => setPage(page + 1)}>صفحهٔ بعد</Button>}
    </div>
  </Card>;
}

function EditorLoader({ id, back }: { id: string; back: () => void }) {
  const entry = useQuery({
    queryKey: ["learning-admin-entry", id],
    queryFn: () => api.get<{ article: Article }>(`${base}/${id}`),
    meta: { persist: false },
    staleTime: 0,
  });
  if (entry.isError) return <div className="space-y-3"><p>دریافت آموزش انجام نشد.</p><Button variant="outline" onClick={back}>بازگشت</Button></div>;
  if (entry.isPending) return <p>در حال باز کردن آموزش…</p>;
  return <ArticleEditor article={entry.data.article} back={back} />;
}

function ArticleEditor({ article, back }: { article: Article; back: () => void }) {
  const [form, setForm] = useState(article);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState<"mobile" | "desktop" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [mediaDeleting, setMediaDeleting] = useState<Asset | null>(null);
  const [error, setError] = useState("");
  const cache = useQueryClient();
  const path = `${base}/${article.id}`;
  const [documentValue, setDocument] = useState(article.document);
  const editor = useLearningEditor(path, article.document, value => {
    setDocument(value);
    setDirty(true);
  });
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function change(values: Partial<Article>) {
    setForm(current => ({ ...current, ...values }));
    setDirty(true);
  }

  const save = useMutation({
    mutationFn: (published: boolean) => api.put<{ article: Article }>(path, { ...form, document: editor?.getJSON(), published }),
    onSuccess: result => {
      setForm(result.article);
      setError("");
      setDirty(false);
      cache.setQueryData(["learning-admin-entry", article.id], result);
      void cache.invalidateQueries({ queryKey: ["learning-admin-feed"] });
      void cache.invalidateQueries({ queryKey: ["learning-feed"] });
      void cache.invalidateQueries({ queryKey: ["learning-entry", article.id] });
      toast.success(result.article.published_at ? "آموزش منتشر شد." : "پیش‌نویس ذخیره شد.");
    },
    onError: err => setError(getErrorMessage(err, "ذخیرهٔ آموزش انجام نشد.")),
  });

  async function upload(event: ChangeEvent<HTMLInputElement>, cover: boolean) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploading) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error("حداکثر حجم ورودی عکس ۴ مگابایت است.");
      return;
    }
    setUploading(true);
    try {
      const { asset } = await api.upload<{ asset: Asset }>(`${path}/images`, file);
      setForm(current => ({ ...current, assets: [...(current.assets ?? []), asset] }));
      if (cover) change({ cover_id: asset.id, cover_alt: "" });
      else if (editor) insertLearningBlock(editor, { type: "mediaImage", attrs: { id: asset.id } });
      toast.success("عکس بارگذاری شد.");
    } catch (err) {
      toast.error(getErrorMessage(err, "بارگذاری عکس انجام نشد."));
    } finally {
      setUploading(false);
    }
  }

  async function download(asset: Asset) {
    try {
      const blob = await fetchLearningImage(`${path}/images/${asset.id}`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = asset.filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(getErrorMessage(err, "دانلود عکس انجام نشد."));
    }
  }

  const busy = save.isPending || uploading;

  useEffect(() => {
    editor?.setEditable(!save.isPending, false);
  }, [editor, save.isPending]);

  const assets = form.assets ?? [];
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Button variant="ghost" disabled={busy} onClick={() => { if (!dirty || window.confirm("تغییرات ذخیره نشده‌اند. از ویرایش خارج شوید؟")) back(); }}>
        <ArrowRight />فهرست آموزش‌ها
      </Button>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">{form.published_at ? "منتشرشده" : "پیش‌نویس"}{dirty ? " · ذخیره‌نشده" : ""}</span>
        <Button size="sm" variant="outline" onClick={() => setPreview("desktop")}><Eye /> پیش‌نمایش</Button>
      </div>
    </div>
    <fieldset className="space-y-4" disabled={busy}>
      <Card className="gap-3 p-4">
        <label className="block text-sm">عنوان آموزش
          <Input value={form.title} maxLength={150} onChange={event => change({ title: event.target.value })} />
        </label>
        <label className="block text-sm">خلاصهٔ کارت
          <textarea value={form.summary} maxLength={300} rows={2} className="mt-1 block w-full rounded-md border bg-background p-2"
            onChange={event => change({ summary: event.target.value })} />
        </label>
        <div className="flex flex-wrap items-end gap-4">
          <label className="block text-sm">موضوع
            <select aria-label="موضوع" className="mt-1 block rounded-md border bg-background p-2" value={form.category}
              onChange={event => change({ category: event.target.value as Category })}>
              {Object.entries(categories).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select>
          </label>
          <fieldset>
            <legend className="text-sm">مخاطبان</legend>
            <div className="flex flex-wrap gap-3">
              {audiences.map(item => <label key={item.bit} className="flex items-center gap-1 text-sm">
                <input type="checkbox" checked={!!(item.bit & form.audiences)} onChange={() => change({ audiences: form.audiences ^ item.bit })} />
                {item.label}
              </label>)}
            </div>
          </fieldset>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={form.featured}
            onChange={event => change({ featured: event.target.checked })} /> نمایش در ابتدای فهرست</label>
        </div>
        <label className="block text-sm">لینک «مطالعهٔ کامل در بلاگ» (اختیاری)
          <Input dir="ltr" type="url" maxLength={1000} value={form.wordpress_url ?? ""} onChange={event => change({ wordpress_url: event.target.value || null })} />
        </label>
      </Card>
      <Card className="gap-3 p-4">
        <h2 className="font-semibold">کاور</h2>
        {form.cover_id && <>
          <PrivateImage path={`${path}/images/${form.cover_id}`} alt={form.cover_alt} className="max-h-52 w-full rounded-lg bg-muted object-contain" />
          <label className="block text-sm">متن جایگزین کاور
            <Input value={form.cover_alt} maxLength={250} onChange={event => change({ cover_alt: event.target.value })} />
          </label>
          <Button size="sm" variant="outline" className="self-start" onClick={() => change({ cover_id: null, cover_alt: "" })}>برداشتن کاور</Button>
        </>}
        <label className="block text-sm">بارگذاری تصویر کاور
          <Input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => void upload(event, true)} />
        </label>
      </Card>
      <Card className="gap-3 p-4">
        <h2 className="font-semibold">متن آموزش</h2>
        {editor && <RichEditor editor={editor} />}
        <label className="block text-sm">بارگذاری تصویر در متن
          <Input type="file" disabled={!editor} accept="image/jpeg,image/png,image/webp" onChange={event => void upload(event, false)} />
        </label>
        <p className="text-xs text-muted-foreground">JPEG، PNG یا WebP تا ۴ مگابایت. تصاویر هنگام بارگذاری فشرده می‌شوند.</p>
        {assets.length > 0 && <details className="space-y-2 rounded-md border p-3">
          <summary className="cursor-pointer text-sm">کتابخانهٔ تصاویر این آموزش</summary>
          {assets.map(asset => <div key={asset.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <span className="break-all text-xs">{asset.filename}</span>
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant="outline" onClick={() => change({ cover_id: asset.id, cover_alt: "" })}>انتخاب به‌عنوان کاور</Button>
              <Button size="sm" variant="outline" disabled={!editor} onClick={() => {
                if (editor) insertLearningBlock(editor, { type: "mediaImage", attrs: { id: asset.id } });
              }}>درج در متن</Button>
              <Button size="sm" variant="ghost" onClick={() => void download(asset)}>دانلود</Button>
              <Button size="sm" variant="ghost" onClick={() => {
                if (usedImageIds(editor?.getJSON() ?? form.document, form.cover_id).has(asset.id)) {
                  toast.error("ابتدا عکس را از متن یا کاور بردارید و آموزش را ذخیره کنید.");
                } else setMediaDeleting(asset);
              }}>حذف تصویر</Button>
            </div>
          </div>)}
        </details>}
      </Card>
      <SeoPanel article={form} editor={editor} change={seo => change({ seo })} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!editor || busy} onClick={() => save.mutate(true)}>{form.published_at ? "ذخیرهٔ نسخهٔ منتشرشده" : "انتشار"}</Button>
        <Button variant="outline" disabled={!editor || busy} onClick={() => save.mutate(false)}>{form.published_at ? "لغو انتشار و ذخیرهٔ پیش‌نویس" : "ذخیرهٔ پیش‌نویس"}</Button>
        <Button variant="ghost" className="text-destructive" onClick={() => setDeleting(true)}>حذف آموزش</Button>
      </div>
    </fieldset>
    <Dialog open={preview !== null} onOpenChange={open => { if (!open) setPreview(null); }}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader><DialogTitle>پیش‌نمایش آموزش</DialogTitle><DialogDescription>نمایش متن جاری پیش از ذخیره یا انتشار</DialogDescription></DialogHeader>
        <div className="flex gap-2">
          <Button size="sm" variant={preview === "desktop" ? "default" : "outline"} onClick={() => setPreview("desktop")}>رایانه</Button>
          <Button size="sm" variant={preview === "mobile" ? "default" : "outline"} onClick={() => setPreview("mobile")}>موبایل</Button>
        </div>
        <div className={preview === "mobile" ? "mx-auto w-full max-w-[390px] rounded-lg border p-3" : "mx-auto w-full max-w-3xl"}>
          <ArticleView article={{ ...form, document: documentValue }} admin />
        </div>
      </DialogContent>
    </Dialog>
    <ConfirmDialog open={deleting} onOpenChange={setDeleting} title="حذف آموزش" description="آموزش و تصاویر آن حذف شوند؟"
      confirmLabel="حذف آموزش" errorMessage="حذف آموزش انجام نشد." onConfirm={async () => {
        await api.delete(path);
        await cache.invalidateQueries({ queryKey: ["learning-admin-feed"] });
        await cache.invalidateQueries({ queryKey: ["learning-feed"] });
        await cache.invalidateQueries({ queryKey: ["learning-entry", article.id] });
        back();
      }} />
    <ConfirmDialog open={!!mediaDeleting} onOpenChange={open => { if (!open) setMediaDeleting(null); }}
      title="حذف تصویر" description="این تصویر از کتابخانهٔ آموزش حذف شود؟" confirmLabel="حذف تصویر"
      errorMessage="حذف تصویر انجام نشد." onConfirm={async () => {
        if (!mediaDeleting) return;
        await api.delete(`${path}/images/${mediaDeleting.id}`);
        setForm(current => ({ ...current, assets: current.assets?.filter(asset => asset.id !== mediaDeleting.id) }));
      }} />
  </div>;
}
