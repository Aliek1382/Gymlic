"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useState } from "react";
import { Apple, Archive, ArchiveRestore, ArrowRight, Dumbbell, FileText, MessageCircle } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelativeTime, toPersianDigits } from "@/lib/persian";
import { useBrowserOnline } from "@/lib/use-browser-online";
import { getToken } from "@/lib/api/client";
import { hasQueryError, isNetworkError } from "@/lib/api/api-error";
import { getPendingMutations, subscribePendingCount, type QueuedMutation } from "@/lib/offline-queue";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/features/dashboard/components/shared/empty-state";
import { ErrorState } from "@/features/dashboard/components/shared/error-state";
import { useArchiveConversation } from "../hooks/use-archive-conversation";
import { useConversation } from "../hooks/use-conversation";
import { useSendMessage } from "../hooks/use-send-message";
import { MessageComposer } from "./message-composer";
import type { ConversationMessage, MessageThread } from "../types/message-types";

const emptyQueue: readonly QueuedMutation[] = [];

const PLAN_ICON = { workout: Dumbbell, nutrition: Apple } as const;

const ROLE_LABEL = { trainer: "مربی شما", athlete: "ورزشکار" } as const;

function MessageContent({ message, online }: { message: ConversationMessage; online: boolean }) {
  const [zoomed, setZoomed] = useState(false);
  const url = online ? message.mediaUrl : null;

  return (
    <>
      {url && message.type === "voice" && <audio controls preload="none" src={url} className="max-w-full" />}
      {url && message.type === "image" && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- user upload on the API host */}
          <img
            src={url}
            alt=""
            loading="lazy"
            onClick={() => setZoomed(true)}
            className="max-h-64 cursor-zoom-in rounded-lg"
          />
          {zoomed && (
            <div
              role="dialog"
              aria-label="نمایش عکس"
              onClick={() => setZoomed(false)}
              className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/80 p-4"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="max-h-full max-w-full rounded-lg" />
            </div>
          )}
        </>
      )}
      {url && message.type === "video" && (
        <video controls preload="metadata" src={url} className="max-h-64 max-w-full rounded-lg" />
      )}
      {url && message.type === "file" && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          download={message.mediaName ?? undefined}
          className="flex items-center gap-2 underline-offset-2 hover:underline"
        >
          <FileText className="size-4 shrink-0" />
          <span className="truncate">{message.mediaName ?? "دانلود فایل"}</span>
        </a>
      )}
      {!online && message.type !== "text" && <p className="text-xs">پیوست · دریافت با اینترنت</p>}
      {message.body && <p className="whitespace-pre-line break-words">{message.body}</p>}
    </>
  );
}

export function ConversationView({
  thread,
  currentUserId,
  onBack,
}: {
  thread: MessageThread;
  currentUserId: string;
  onBack?: () => void;
}) {
  const online = useBrowserOnline();
  const conversation = useConversation(thread.counterpartId);
  const sendMessage = useSendMessage(thread.counterpartId);
  const archive = useArchiveConversation();
  const scrollRef = useRef<HTMLDivElement>(null);

  const messages = conversation.data?.messages ?? [];
  const plans = conversation.data?.plans ?? [];
  const blocked = hasQueryError(conversation) && !isNetworkError(conversation.error);
  const queue = useSyncExternalStore(subscribePendingCount, getPendingMutations, () => emptyQueue);
  const token = getToken();
  const pending = queue.flatMap(record => {
    const body = record.body as { recipient_id?: string; type?: string; body?: string; client_id?: string } | null;
    return token && record.token === token && record.url === "/messages" && record.method === "POST" &&
      body?.recipient_id === thread.counterpartId && body.type === "text" && body.body &&
      !messages.some(message => message.id === body.client_id)
      ? [{ id: record.id, text: body.body, createdAt: record.createdAt }]
      : [];
  }).sort((a, b) => a.createdAt - b.createdAt);

  // Land on the newest message, the way a chat does — including after a
  // reply arrives over Realtime while the thread is open.
  useEffect(() => {
    const container = scrollRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [messages.length, pending.length]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        {onBack && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={onBack}
            aria-label="بازگشت به فهرست گفتگوها"
          >
            <ArrowRight />
          </Button>
        )}
        <Avatar className="size-10 shrink-0">
          <AvatarImage src={thread.avatarUrl ?? undefined} />
          <AvatarFallback className="text-xs">{thread.name.slice(0, 2)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{thread.name}</p>
          <p className="text-xs text-muted-foreground">
            {ROLE_LABEL[thread.counterpartRole]}
            {thread.planCount > 0
              ? ` · ${toPersianDigits(thread.planCount)} برنامه مشترک`
              : " · هنوز برنامه‌ای ثبت نشده"}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mr-auto shrink-0 gap-1.5 text-xs"
          disabled={!online || archive.isPending}
          onClick={() =>
            archive.mutate({ counterpartId: thread.counterpartId, archived: !thread.isArchived })
          }
        >
          {thread.isArchived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
          {thread.isArchived ? "خروج از آرشیو" : "آرشیو"}
        </Button>
      </div>

      {!online && <p className="border-b px-4 py-2 text-xs text-muted-foreground">نسخهٔ ذخیره‌شدهٔ گفتگو</p>}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {online && conversation.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-14 w-2/3 rounded-xl" />
            <Skeleton className="h-14 w-1/2 rounded-xl" />
            <Skeleton className="h-14 w-3/5 rounded-xl" />
          </div>
        ) : blocked ? (
          <ErrorState message="بارگذاری گفتگو با خطا مواجه شد." />
        ) : messages.length === 0 && pending.length === 0 ? (
          <EmptyState
            icon={MessageCircle}
            title={online ? "هنوز پیامی رد و بدل نشده است." : "پیام ذخیره‌شده‌ای برای این گفتگو وجود ندارد."}
            description={online ? "اولین پیام را شما بنویسید. اگر درباره یکی از برنامه‌هاست، می‌توانید آن را هم انتخاب کنید." : "با اتصال، پیام‌های تازه دریافت می‌شوند."}
          />
        ) : (
          <ul className="space-y-3">
            {messages.map((message, index) => {
              const isOwn = message.authorId === currentUserId;
              // Plan-attached messages and plain ones share one timeline, so
              // the plan is named whenever it changes — a chip on every
              // message would be noise in a run about the same plan, and a
              // direct message has nothing to name.
              const showPlan =
                message.planId !== null &&
                (index === 0 || messages[index - 1].planId !== message.planId);
              const PlanIcon = message.planKind ? PLAN_ICON[message.planKind] : null;

              return (
                <li key={message.id} className="space-y-2">
                  {showPlan && (
                    <div className="flex items-center justify-center">
                      <span className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-[11px] text-muted-foreground">
                        {PlanIcon && <PlanIcon className="size-3" />}
                        {message.planTitle}
                      </span>
                    </div>
                  )}

                  <div className={cn("flex items-start gap-2", isOwn && "flex-row-reverse")}>
                    <Avatar className="size-7 shrink-0">
                      <AvatarImage src={message.authorAvatarUrl ?? undefined} />
                      <AvatarFallback className="text-[10px]">
                        {message.authorName.slice(0, 2)}
                      </AvatarFallback>
                    </Avatar>
                    <div
                      className={cn(
                        "min-w-0 max-w-[85%] space-y-0.5 rounded-xl px-3 py-2 text-sm",
                        isOwn ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                      )}
                    >
                      <div
                        className={cn(
                          "flex items-baseline gap-2 text-[11px]",
                          isOwn ? "text-primary-foreground/70" : "text-muted-foreground"
                        )}
                      >
                        <span className="font-medium">{message.authorName}</span>
                        <span>{formatRelativeTime(new Date(message.createdAt))}</span>
                      </div>
                      <MessageContent message={message} online={online} />
                    </div>
                  </div>
                </li>
              );
            })}
            {pending.map(entry => <li key={entry.id} className="flex justify-end">
              <div className="max-w-[85%] space-y-1 rounded-xl border border-primary/30 bg-muted px-3 py-2 text-sm">
                <p className="whitespace-pre-line break-words">{entry.text}</p>
                <p role="status" className="text-xs text-muted-foreground">در انتظار ارسال</p>
              </div>
            </li>)}
          </ul>
        )}
      </div>

      {(online && conversation.isLoading) || blocked ? null : conversation.data?.readOnly ? (
        <p className="border-t border-border px-4 py-3 text-center text-xs text-muted-foreground">
          این گفت‌وگو به‌خاطر پایان اشتراک مربی فعلاً فقط‌خواندنی است؛ با تمدید اشتراک دوباره باز می‌شود.
        </p>
      ) : (
        <MessageComposer
          plans={plans}
          isPending={sendMessage.isPending}
          onSend={async (input) => {
            await sendMessage.mutateAsync(input);
          }}
        />
      )}
    </div>
  );
}
