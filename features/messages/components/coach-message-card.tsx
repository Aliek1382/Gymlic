"use client";

import Link from "next/link";
import { ChevronLeft, MessageCircle } from "lucide-react";

import { Card } from "@/components/ui/card";
import { formatNumber } from "@/lib/persian";
import { useMessageThreads } from "../hooks/use-message-threads";

export function CoachMessageCard() {
  const threads = useMessageThreads();
  const unread = (threads.data ?? []).filter(thread => !thread.isArchived && thread.unreadCount > 0);
  const count = unread.reduce((total, thread) => total + thread.unreadCount, 0);
  if (!count) return null;

  const href = unread.length === 1 ? `/messages?with=${unread[0].counterpartId}` : "/messages";
  return (
    <Card className="gap-0 p-0">
      <Link href={href} className="flex min-h-11 items-center gap-3 rounded-2xl p-4 hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
        <MessageCircle aria-hidden="true" className="size-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">پیام مربی</h2>
          <p className="text-sm text-muted-foreground">{formatNumber(count)} پیام خوانده‌نشده</p>
        </div>
        <ChevronLeft aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </Card>
  );
}
