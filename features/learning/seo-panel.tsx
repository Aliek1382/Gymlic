"use client";

import type { Editor } from "@tiptap/core";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { aparatEmbed, safeLink, seoFields, type Article, type Seo } from "./model";

function exportHtml(editor: Editor, article: Article) {
  const page = new DOMParser().parseFromString(editor.getHTML(), "text/html");
  for (const node of page.querySelectorAll("[data-learning-block]")) {
    const kind = node.getAttribute("data-learning-block");
    const replacement = page.createElement("p");
    const href = safeLink(node.getAttribute("url") ?? "");
    if (kind === "mediaImage") {
      const file = article.assets?.find(asset => asset.id === node.getAttribute("id"));
      const details = [file?.filename, node.getAttribute("alt"), node.getAttribute("caption")].filter(Boolean).join(" · ");
      replacement.textContent = `[تصویر را در وردپرس بارگذاری کنید: ${details}]`;
    } else if (href && (kind === "actionLink" || aparatEmbed(href))) {
      const anchor = page.createElement("a");
      anchor.href = new URL(href, window.location.origin).href;
      anchor.textContent = node.getAttribute("title") || node.getAttribute("label") || "ویدئوی آموزشی";
      replacement.append(anchor);
    }
    node.replaceWith(replacement);
  }
  for (const link of page.querySelectorAll("a[href]")) {
    const href = safeLink(link.getAttribute("href") ?? "");
    if (href) link.setAttribute("href", new URL(href, window.location.origin).href);
    else link.replaceWith(...link.childNodes);
  }
  return page.body.innerHTML;
}

async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success("در کلیپ‌بورد کپی شد.");
  } catch {
    toast.error("کپی انجام نشد. دسترسی کلیپ‌بورد مرورگر را بررسی کنید.");
  }
}

export function SeoPanel({ article, editor, change }: {
  article: Article; editor: Editor | null; change: (seo: Seo) => void;
}) {
  const seo = article.seo ?? {};
  const title = seo.title || article.title;
  const description = seo.description || article.summary;
  const content = editor?.getText() ?? "";
  const keyword = seo.keyword?.trim().toLocaleLowerCase("fa") ?? "";
  return <details className="space-y-3 rounded-xl border p-4">
    <summary className="cursor-pointer font-semibold">سئو و خروجی وردپرس</summary>
    <p className="text-sm text-muted-foreground">این فیلدها برای نسخهٔ وردپرس آماده می‌شوند. آموزش داخل جیم‌لیک خصوصی است و برای گوگل ایندکس نمی‌شود.</p>
    <div className="grid gap-3 md:grid-cols-2">
      {(Object.keys(seoFields) as (keyof Seo)[]).map(key => {
        const field = seoFields[key];
        const value = seo[key] ?? "";
        return <label key={key} className="space-y-1 text-sm">
          <span>{field.label}</span>
          <Input value={value} maxLength={field.max} dir={key === "canonical" ? "ltr" : undefined}
            onChange={event => change({ ...seo, [key]: event.target.value })} />
          {"recommended" in field && <span className={value.length > field.recommended ? "text-destructive" : "text-muted-foreground"}>
            {value.length.toLocaleString("fa-IR")} نویسه · حدود پیشنهادی {field.recommended.toLocaleString("fa-IR")}
          </span>}
        </label>;
      })}
    </div>
    <div className="rounded-lg bg-muted/50 p-3">
      <p className="text-xs text-muted-foreground">پیش‌نمایش نتیجهٔ جست‌وجوی وردپرس</p>
      <p className="mt-2 break-all text-xs text-muted-foreground" dir="ltr">{seo.canonical || article.wordpress_url || seo.slug || "…"}</p>
      <p className="font-semibold text-primary">{title}</p>
      <p className="text-sm text-muted-foreground">{description}</p>
      {keyword && <p className="mt-2 text-xs">
        عبارت کلیدی {title.toLocaleLowerCase("fa").includes(keyword) ? "در عنوان هست" : "در عنوان نیست"} و {content.toLocaleLowerCase("fa").includes(keyword) ? "در متن هست." : "در متن نیست."}
      </p>}
    </div>
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" onClick={() => void copy([
        `عنوان سئو: ${title}`, `توضیحات متا: ${description}`,
        ...(["slug","keyword","canonical","social_title","social_description"] as const)
          .filter(key => seo[key]).map(key => `${seoFields[key].label}: ${seo[key]}`),
      ].join("\n"))}>کپی اطلاعات سئو</Button>
      <Button type="button" size="sm" variant="outline" disabled={!editor} onClick={() => {
        if (editor) void copy(exportHtml(editor, article));
      }}>کپی HTML برای وردپرس</Button>
    </div>
    <p className="text-xs text-muted-foreground">برای انتقال عکس‌ها، آن‌ها را از کتابخانهٔ تصاویر دانلود و در وردپرس بارگذاری کنید. در HTML کپی‌شده، جای تصویر و توضیحش مشخص است.</p>
  </details>;
}
