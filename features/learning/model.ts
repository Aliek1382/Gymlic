import type { JSONContent } from "@tiptap/core";

export const categories = {
  training: "نکات تمرینی",
  nutrition: "نکات تغذیه",
  video: "ویدئوهای آموزشی",
  tips: "توصیه‌های کوتاه و کاربردی",
} as const;

export const audiences = [
  { bit: 1, label: "ورزشکار" },
  { bit: 2, label: "مربی" },
  { bit: 4, label: "باشگاه" },
] as const;

export const seoFields = {
  title: { label: "عنوان سئو", max: 120, recommended: 60 },
  description: { label: "توضیحات متا", max: 320, recommended: 160 },
  slug: { label: "نامک وردپرس", max: 150 },
  keyword: { label: "عبارت کلیدی اصلی", max: 120 },
  canonical: { label: "نشانی مرجع در وردپرس", max: 1000 },
  social_title: { label: "عنوان شبکه‌های اجتماعی", max: 150 },
  social_description: { label: "توضیح شبکه‌های اجتماعی", max: 320 },
} as const;

export type Category = keyof typeof categories;
export type Seo = Partial<Record<keyof typeof seoFields, string>>;
export type Asset = { id: string; filename: string };
export type ArticleSummary = {
  id: string;
  title: string;
  summary: string;
  category: Category;
  audiences: number;
  cover_id: string | null;
  cover_alt: string;
  featured: boolean;
  published_at: string | null;
  updated_at: string;
  revision: number;
};
export type Article = ArticleSummary & {
  document: JSONContent;
  wordpress_url: string | null;
  seo?: Seo;
  assets?: Asset[];
};
export type Feed = { available: boolean; items: ArticleSummary[]; more: boolean };

export function safeLink(input: string): string | undefined {
  const value = input.trim();
  if (!value || /[\s\u0000-\u001f\u007f\\]/u.test(value)) return;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (!/^https:\/\//i.test(value)) return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return value;
  } catch {
    return;
  }
}

export function aparatEmbed(url: string): string | undefined {
  const video = /^https:\/\/(?:www\.)?aparat\.com\/v\/([a-z0-9]{3,30})\/?(?:[?#].*)?$/i.exec(url.trim());
  if (video) return `https://www.aparat.com/video/video/embed/videohash/${video[1]}/vt/frame`;
}

export function usedImageIds(document: JSONContent, cover: string | null): Set<string> {
  const ids = new Set(cover ? [cover] : []);
  for (const block of document.content ?? []) {
    if (block.type === "mediaImage" && typeof block.attrs?.id === "string") ids.add(block.attrs.id);
  }
  return ids;
}
