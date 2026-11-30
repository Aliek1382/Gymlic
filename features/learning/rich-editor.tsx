"use client";

import { Node, type Editor, type JSONContent } from "@tiptap/core";
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, useEditorState, type NodeViewProps } from "@tiptap/react";
import { TableKit } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import { useState } from "react";
import { ArrowDown, ArrowUp, Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Minus, Quote, Redo2, Strikethrough, Underline, Undo2, Unlink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PrivateImage } from "./article-view";
import { aparatEmbed, safeLink } from "./model";

function moveBlock(props: NodeViewProps, step: -1 | 1) {
  const pos = props.getPos();
  if (typeof pos !== "number") return;
  const { doc, tr } = props.editor.state;
  const index = doc.resolve(pos).index();
  const next = index + step;
  if (next < 0 || next >= doc.childCount) return;
  const offset = step === -1 ? pos - doc.child(next).nodeSize : pos + doc.child(next).nodeSize;
  props.editor.view.dispatch(tr.delete(pos, pos + props.node.nodeSize).insert(offset, props.node));
}

function MediaNode(props: NodeViewProps) {
  const { node, extension, updateAttributes, deleteNode } = props;
  const attrs = node.attrs;
  const kind = node.type.name;
  return <NodeViewWrapper contentEditable={false}
    className="space-y-2 rounded-lg border p-3" data-drag-handle>
    <div className="flex items-center justify-between gap-2 text-sm">
      <span>{kind === "mediaImage" ? "تصویر" : kind === "aparatVideo" ? "ویدئوی آپارات" : "دکمهٔ لینک"}</span>
      <div className="flex gap-1">
        <Button type="button" size="icon" variant="ghost" title="انتقال به بالا" aria-label="انتقال به بالا" onClick={() => moveBlock(props, -1)}><ArrowUp /></Button>
        <Button type="button" size="icon" variant="ghost" title="انتقال به پایین" aria-label="انتقال به پایین" onClick={() => moveBlock(props, 1)}><ArrowDown /></Button>
        <Button type="button" size="icon" variant="ghost" title="حذف بخش" aria-label="حذف بخش" onClick={deleteNode}><X /></Button>
      </div>
    </div>
    {kind === "mediaImage" ? <>
      <PrivateImage path={`${extension.options.base}/images/${attrs.id}`} alt={attrs.alt} className="max-h-44 w-full bg-muted object-contain" />
      <label className="block text-xs">متن جایگزین تصویر
        <Input value={attrs.alt} maxLength={250} onChange={event => updateAttributes({ alt: event.target.value })} />
      </label>
      <label className="block text-xs">توضیح زیر تصویر
        <Input value={attrs.caption} maxLength={500} onChange={event => updateAttributes({ caption: event.target.value })} />
      </label>
    </> : <>
      <label className="block text-xs">{kind === "aparatVideo" ? "عنوان ویدئو" : "متن دکمه"}
        <Input value={(kind === "aparatVideo" ? attrs.title : attrs.label) ?? ""} maxLength={kind === "aparatVideo" ? 150 : 100}
          onChange={event => updateAttributes({ [kind === "aparatVideo" ? "title" : "label"]: event.target.value })} />
      </label>
      <label className="block text-xs">{kind === "aparatVideo" ? "نشانی ویدئو در آپارات" : "نشانی مقصد"}
        <Input dir="ltr" value={attrs.url} maxLength={1000} onChange={event => updateAttributes({ url: event.target.value })} />
      </label>
    </>}
  </NodeViewWrapper>;
}

function media(name: string, attrs: Record<string, string>, base: string) {
  return Node.create({
    name,
    group: "learningEmbed",
    atom: true,
    draggable: true,
    addOptions: () => ({ base }),
    addAttributes: () => Object.fromEntries(Object.entries(attrs).map(([key, value]) => [key, { default: value }])),
    addNodeView: () => ReactNodeViewRenderer(MediaNode),
    // Use text on paste from other editors. Media must be added via an article's own assets.
    renderHTML: ({ HTMLAttributes }) => ["div", { ...HTMLAttributes, "data-learning-block": name }],
  });
}

export function insertLearningBlock(editor: Editor, node: JSONContent) {
  const selection = editor.state.selection.$to;
  const pos = selection.depth === 0 ? selection.pos : selection.after(1);
  editor.chain().focus().insertContentAt(pos, node).run();
}

export function useLearningEditor(base: string, initial: JSONContent, onChange: (doc: JSONContent) => void) {
  return useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        codeBlock: false,
        document: false,
        link: { openOnClick: false, autolink: false, linkOnPaste: false, isAllowedUri: href => !!safeLink(href) },
      }),
      TableKit.configure({ table: { renderWrapper: true } }),
      Node.create({ name: "doc", topNode: true, content: "(block | learningEmbed)+" }),
      media("mediaImage", { id: "", alt: "", caption: "" }, base),
      media("aparatVideo", { url: "", title: "" }, base),
      media("actionLink", { url: "", label: "" }, base),
    ],
    editorProps: { attributes: { dir: "rtl", lang: "fa", "aria-label": "متن آموزش" } },
    content: initial,
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
  });
}

export function RichEditor({ editor }: { editor: Editor }) {
  const [dialog, setDialog] = useState<"link" | "video" | "action" | null>(null);
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"), italic: current.isActive("italic"), underline: current.isActive("underline"),
      strike: current.isActive("strike"), heading2: current.isActive("heading", { level: 2 }),
      heading3: current.isActive("heading", { level: 3 }),
      quote: current.isActive("blockquote"), bullet: current.isActive("bulletList"), ordered: current.isActive("orderedList"),
      link: current.isActive("link"), table: current.isActive("table"),
    }),
  });
  const commands = [
    { label: "درشت", icon: Bold, active: state.bold, run: () => editor.chain().focus().toggleBold().run() },
    { label: "مایل", icon: Italic, active: state.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { label: "زیرخط", icon: Underline, active: state.underline, run: () => editor.chain().focus().toggleUnderline().run() },
    { label: "خط خورده", icon: Strikethrough, active: state.strike, run: () => editor.chain().focus().toggleStrike().run() },
    { label: "تیتر", icon: Heading2, active: state.heading2, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { label: "زیرتیتر", icon: Heading3, active: state.heading3, run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { label: "فهرست نشانه‌دار", icon: List, active: state.bullet, run: () => editor.chain().focus().toggleBulletList().run() },
    { label: "فهرست شماره‌دار", icon: ListOrdered, active: state.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
    { label: "نقل‌قول", icon: Quote, active: state.quote, run: () => editor.chain().focus().toggleBlockquote().run() },
    { label: "خط جداکننده", icon: Minus, run: () => editor.chain().focus().setHorizontalRule().run() },
    { label: "بازگردانی", icon: Undo2, run: () => editor.chain().focus().undo().run() },
    { label: "انجام دوباره", icon: Redo2, run: () => editor.chain().focus().redo().run() },
    { label: "حذف لینک", icon: Unlink, run: () => editor.chain().focus().extendMarkRange("link").unsetLink().run() },
  ];

  function open(kind: typeof dialog) {
    setDialog(kind);
    setLabel("");
    setUrl(kind === "link" ? editor.getAttributes("link").href ?? "" : "");
    setError("");
  }

  function add() {
    const href = safeLink(url);
    if (!href || (dialog === "video" && !aparatEmbed(href))) {
      setError(dialog === "video" ? "نشانی صفحهٔ ویدئو در آپارات را وارد کنید." : "نشانی معتبر https:// یا مسیر داخل جیم‌لیک را وارد کنید.");
      return;
    }
    if (dialog === "link") {
      if (editor.state.selection.empty && !state.link) {
        setError("برای افزودن لینک، ابتدا متن موردنظر را انتخاب کنید.");
        return;
      }
      editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    } else if (dialog === "video") {
      insertLearningBlock(editor, { type: "aparatVideo", attrs: { url: href, title: label.trim() } });
    } else {
      if (!label.trim()) {
        setError("متن دکمه را وارد کنید.");
        return;
      }
      insertLearningBlock(editor, { type: "actionLink", attrs: { url: href, label: label.trim() } });
    }
    setDialog(null);
  }

  return <div className="overflow-hidden rounded-lg border">
    <div role="toolbar" aria-label="قالب‌بندی متن" className="flex flex-wrap gap-1 border-b bg-muted/40 p-2">
      {commands.map(({ label: text, icon: Icon, active, run }) => <Button key={text} type="button" size="icon" title={text}
        aria-label={text} aria-pressed={active} variant={active ? "secondary" : "ghost"}
        onMouseDown={event => event.preventDefault()} onClick={run}><Icon /></Button>)}
      <Button type="button" size="sm" variant="ghost" onMouseDown={event => event.preventDefault()} onClick={() => open("link")}><Link2 /> لینک</Button>
      <Button type="button" size="sm" variant="outline" onClick={() => open("video")}>ویدئوی آپارات</Button>
      <Button type="button" size="sm" variant="outline" onClick={() => open("action")}>دکمهٔ لینک</Button>
      <Button type="button" size="sm" variant="outline" disabled={state.table}
        onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()}>جدول</Button>
    </div>
    {state.table && <div className="flex flex-wrap gap-1 border-b p-2" aria-label="ویرایش جدول">
      <Button type="button" size="sm" variant="ghost" onClick={() => editor.chain().focus().addRowAfter().run()}>افزودن ردیف</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => editor.chain().focus().addColumnAfter().run()}>افزودن ستون</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => editor.chain().focus().deleteRow().run()}>حذف ردیف</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => editor.chain().focus().deleteColumn().run()}>حذف ستون</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => editor.chain().focus().deleteTable().run()}>حذف جدول</Button>
    </div>}
    {dialog && <div className="space-y-2 border-b p-3">
      <label className="block text-sm">نشانی لینک<Input dir="ltr" value={url} onChange={event => setUrl(event.target.value)} /></label>
      {dialog !== "link" && <label className="block text-sm">{dialog === "video" ? "عنوان ویدئو (اختیاری)" : "متن دکمه"}
        <Input value={label} maxLength={dialog === "video" ? 150 : 100} onChange={event => setLabel(event.target.value)} />
      </label>}
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={add}>ثبت لینک</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setDialog(null)}>انصراف</Button>
      </div>
    </div>}
    <div className="learning-prose px-4 py-3"><EditorContent editor={editor} /></div>
  </div>;
}
