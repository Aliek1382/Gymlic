"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, BookOpen, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api/client";
import { ArticleView, PrivateImage } from "./article-view";
import { categories, type Article, type ArticleSummary, type Category, type Feed } from "./model";

function articleHref(id: string) {
  return `/learning/read/?id=${encodeURIComponent(id)}`;
}

function useFeed(category: Category | "", search: string, page: number) {
  return useQuery({
    queryKey: ["learning-feed", category, search, page],
    queryFn: () => api.get<Feed>(`/learning?${new URLSearchParams({ category, q: search, page: String(page) })}`),
    meta: { persist: false },
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

function ArticleCard({ item }: { item: ArticleSummary }) {
  return <Card className="gap-0 overflow-hidden py-0 transition-colors hover:border-primary/40">
    <Link href={articleHref(item.id)} className="block h-full focus-visible:outline-2 focus-visible:outline-primary">
      {item.cover_id && <PrivateImage path={`/learning/${item.id}/images/${item.cover_id}`}
        alt={item.cover_alt} className="aspect-video w-full bg-muted object-cover" />}
      <div className="space-y-2 p-4">
        <p className="text-xs font-medium text-primary">{categories[item.category]}</p>
        <h2 className="font-semibold">{item.title}</h2>
        <p className="line-clamp-3 text-sm leading-6 text-muted-foreground">{item.summary}</p>
        <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">خواندن آموزش <ArrowLeft className="size-4" /></span>
      </div>
    </Link>
  </Card>;
}

export function LearningPage() {
  const [category, setCategory] = useState<Category | "">("");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const feed = useFeed(category, search, page);
  return <div className="space-y-5">
    <div className="space-y-1">
      <h1 className="text-xl font-bold">آموزش و نکته</h1>
      <p className="text-sm text-muted-foreground">نکات تمرین و تغذیه، ویدئوها و راهنماهای کوتاه جیم‌لیک</p>
    </div>
    <div className="flex flex-wrap gap-2" aria-label="موضوع آموزش">
      <Button size="sm" variant={!category ? "default" : "outline"} aria-pressed={!category} onClick={() => { setCategory(""); setPage(1); }}>
        همه
      </Button>
      {(Object.entries(categories) as [Category, string][]).map(([key, title]) =>
        <Button key={key} size="sm" variant={category === key ? "default" : "outline"} aria-pressed={category === key}
          onClick={() => { setCategory(key); setPage(1); }}>{title}</Button>)}
    </div>
    <form className="flex max-w-lg gap-2" onSubmit={event => {
      event.preventDefault();
      setPage(1);
      setSearch(text.trim());
    }}>
      <Input aria-label="جست‌وجوی آموزش‌ها" placeholder="جست‌وجو در عنوان و خلاصه" maxLength={100}
        value={text} onChange={event => setText(event.target.value)} />
      <Button type="submit" variant="outline"><Search /> جست‌وجو</Button>
      {search && <Button type="button" variant="ghost" onClick={() => { setText(""); setSearch(""); setPage(1); }}>پاک کردن</Button>}
    </form>
    {feed.isError ? <p role="alert" className="text-sm text-destructive">
      دریافت آموزش‌ها انجام نشد. <button className="underline" onClick={() => void feed.refetch()}>تلاش دوباره</button>
    </p> : feed.isPending ? <p className="text-sm text-muted-foreground">در حال دریافت آموزش‌ها…</p>
      : feed.data.items.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {feed.data.items.map(item => <ArticleCard key={item.id} item={item} />)}
      </div> : <Card className="items-center gap-2 p-8 text-center text-sm text-muted-foreground">
        <BookOpen className="size-7" />
        <p>{search || category ? "آموزشی با این فیلترها پیدا نشد." : "هنوز آموزشی برای حساب شما منتشر نشده است."}</p>
      </Card>}
    <div className="flex gap-2">
      {page > 1 && <Button size="sm" variant="outline" onClick={() => setPage(page - 1)}>صفحهٔ قبل</Button>}
      {feed.data?.more && <Button size="sm" variant="outline" onClick={() => setPage(page + 1)}>صفحهٔ بعد</Button>}
    </div>
  </div>;
}

function Reader() {
  const id = useSearchParams().get("id");
  const valid = !!id && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
  const result = useQuery({
    queryKey: ["learning-entry", id],
    enabled: valid,
    queryFn: () => api.get<{ article: Article }>(`/learning/${id}`),
    meta: { persist: false },
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: false,
  });
  return <div className="mx-auto max-w-3xl space-y-4">
    <Button asChild size="sm" variant="ghost"><Link href="/learning/"><ArrowRight /> همهٔ آموزش‌ها</Link></Button>
    {!valid || result.isError ? <p role="alert" className="text-sm text-muted-foreground">این آموزش پیدا نشد یا در دسترس حساب شما نیست.</p>
      : result.isPending ? <p className="text-sm text-muted-foreground">در حال باز کردن آموزش…</p>
        : <Card className="p-4 sm:p-6"><ArticleView article={result.data.article} /></Card>}
  </div>;
}

export function LearningReader() {
  return <Suspense fallback={<p className="text-sm text-muted-foreground">در حال باز کردن آموزش…</p>}><Reader /></Suspense>;
}

export function RelatedLearning({ category }: { category: "training" | "nutrition" }) {
  const feed = useFeed(category, "", 1);
  const related = feed.data?.items.filter(item => item.featured).slice(0, 2);
  if (feed.isError || !related?.length) return null;
  return <section className="space-y-2 rounded-xl border p-3">
    <h2 className="text-sm font-medium">آموزش‌های مرتبط</h2>
    {related.map(item => <Link key={item.id} href={articleHref(item.id)} className="flex items-center justify-between gap-2 text-sm text-primary hover:underline">
      {item.title}<ArrowLeft className="size-4 shrink-0" />
    </Link>)}
  </section>;
}
