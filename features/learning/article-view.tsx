"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { JSONContent } from "@tiptap/core";
import { ArrowUpLeft, ImageOff, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getApiBaseUrl, getToken } from "@/lib/api/client";
import { aparatEmbed, categories, safeLink, type Article } from "./model";

export async function fetchLearningImage(path: string, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch(getApiBaseUrl() + path, {
    headers: { Authorization: `Bearer ${getToken() ?? ""}` },
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("دریافت تصویر انجام نشد.");
  return response.blob();
}

function ImagePreview({ path, alt, className }: { path: string; alt: string; className?: string }) {
  const [src, setSrc] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void fetchLearningImage(path, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path]);
  if (failed) return <div className="flex aspect-video items-center justify-center bg-muted text-muted-foreground" aria-label="تصویر در دسترس نیست"><ImageOff /></div>;
  if (!src) return <div className="aspect-video animate-pulse bg-muted" aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element -- protected blob URL
  return <img src={src} alt={alt} className={className ?? "max-h-[36rem] w-full rounded-xl object-contain"} />;
}

export function PrivateImage(props: { path: string; alt: string; className?: string }) {
  return <ImagePreview key={props.path} {...props} />;
}

export function AparatPlayer({ url, title }: { url: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  const src = aparatEmbed(url);
  if (!src) return null;
  return playing ? <iframe className="aspect-video w-full rounded-xl bg-black" src={src} title={title || "ویدئوی آموزشی"}
    referrerPolicy="no-referrer" allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen />
    : <button type="button" className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl bg-muted p-4 text-primary"
      onClick={() => setPlaying(true)}><PlayCircle className="size-9" />{title || "پخش ویدئو در آپارات"}</button>;
}

const markTag = { bold: "strong", italic: "em", underline: "u", strike: "s", code: "code" } as const;

function renderNode(node: JSONContent, imageBase: string, key: number): ReactNode {
  const children = node.content?.map((child, index) => renderNode(child, imageBase, index));
  switch (node.type) {
    case "text": {
      let value: ReactNode = node.text;
      for (const mark of node.marks ?? []) {
        if (mark.type === "link") {
          const href = safeLink(mark.attrs?.href ?? "");
          if (href) value = <a href={href} rel="noreferrer noopener" target={href.startsWith("/") ? undefined : "_blank"}>{value}</a>;
        } else {
          const Tag = markTag[mark.type as keyof typeof markTag];
          if (Tag) value = <Tag>{value}</Tag>;
        }
      }
      return <span key={key}>{value}</span>;
    }
    case "heading": {
      const Tag = node.attrs?.level === 4 ? "h4" : node.attrs?.level === 3 ? "h3" : "h2";
      return <Tag key={key}>{children}</Tag>;
    }
    case "paragraph": return <p key={key}>{children?.length ? children : <br />}</p>;
    case "blockquote": return <blockquote key={key}>{children}</blockquote>;
    case "bulletList": return <ul key={key}>{children}</ul>;
    case "orderedList": return <ol key={key} start={node.attrs?.start ?? 1}>{children}</ol>;
    case "listItem": return <li key={key}>{children}</li>;
    case "table": return <div key={key} className="overflow-x-auto"><table><tbody>{children}</tbody></table></div>;
    case "tableRow": return <tr key={key}>{children}</tr>;
    case "tableCell":
    case "tableHeader": {
      const Tag = node.type === "tableHeader" ? "th" : "td";
      return <Tag key={key} colSpan={node.attrs?.colspan ?? 1} rowSpan={node.attrs?.rowspan ?? 1}>{children}</Tag>;
    }
    case "horizontalRule": return <hr key={key} />;
    case "hardBreak": return <br key={key} />;
    case "mediaImage": return <figure key={key}>
      <PrivateImage path={`${imageBase}/images/${node.attrs?.id}`} alt={node.attrs?.alt ?? ""} />
      {node.attrs?.caption && <figcaption className="text-center text-sm text-muted-foreground">{node.attrs.caption}</figcaption>}
    </figure>;
    case "aparatVideo": return <AparatPlayer key={key} url={node.attrs?.url ?? ""} title={node.attrs?.title ?? ""} />;
    case "actionLink": {
      const href = safeLink(node.attrs?.url ?? "");
      return href ? <Button key={key} asChild><a href={href} target={href.startsWith("/") ? undefined : "_blank"} rel="noreferrer noopener">{node.attrs?.label}<ArrowUpLeft /></a></Button> : null;
    }
    default: return null;
  }
}

export function ArticleView({ article, admin = false }: { article: Article; admin?: boolean }) {
  const base = `${admin ? "/admin" : ""}/learning/${article.id}`;
  const wordpress = article.wordpress_url && safeLink(article.wordpress_url);
  return <article className="space-y-5" dir="rtl">
    <header className="space-y-2">
      <p className="text-xs font-medium text-primary">{categories[article.category]}</p>
      <h1 className="text-xl font-bold sm:text-2xl">{article.title}</h1>
      {article.summary && <p className="whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{article.summary}</p>}
    </header>
    {article.cover_id && <PrivateImage path={`${base}/images/${article.cover_id}`} alt={article.cover_alt}
      className="max-h-96 w-full rounded-xl bg-muted object-contain" />}
    <div className="learning-prose">{article.document.content?.map((node, i) => renderNode(node, base, i))}</div>
    {wordpress && <Button asChild variant="outline"><a href={wordpress} target="_blank" rel="noopener noreferrer">
      مطالعهٔ کامل در بلاگ <ArrowUpLeft />
    </a></Button>}
  </article>;
}
