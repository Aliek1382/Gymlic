"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { todayClassesOptions } from "@/features/classes/class-service";
import { useWorkoutToday } from "@/features/athletes/hooks/use-workout-today";
import { conversationQueryKey } from "@/features/messages/hooks/use-conversation";
import { messageThreadsQueryKey } from "@/features/messages/hooks/use-message-threads";
import { getConversation, listMessageThreads } from "@/features/messages/services/message-service";
import { recentMessageThreads } from "@/features/messages/services/offline-messages";
import { useFeatureCheck } from "@/features/site-settings";
import { getToken } from "@/lib/api/client";
import { isViewAsTab } from "@/lib/view-as";

export function InboxClassesOfflinePreparation({ clubId }: { clubId?: string }) {
  const client = useQueryClient();
  const messages = useFeatureCheck()("messages");
  const date = useWorkoutToday(!!clubId);

  useEffect(() => {
    const token = getToken();
    if (!token || isViewAsTab()) return;
    let active = true;
    const canPrepare = () => active && navigator.onLine && getToken() === token;
    const warmClub = () => {
      if (clubId && canPrepare()) {
        navigator.serviceWorker?.controller?.postMessage({ type: "PREPARE_OFFLINE_SHELLS", audience: "club" });
      }
    };
    const prepare = async () => {
      if (!canPrepare()) return;
      if (clubId) {
        warmClub();
        await client.prefetchQuery(todayClassesOptions(clubId, date));
      } else if (messages) {
        const threads = await client.fetchQuery({ queryKey: messageThreadsQueryKey(), queryFn: listMessageThreads });
        if (!canPrepare()) return;
        // Limit concurrency as well as the number of conversations warmed.
        for (const thread of recentMessageThreads(threads)) {
          if (!canPrepare()) return;
          const id = thread.counterpartId;
          await client.prefetchQuery({ queryKey: conversationQueryKey(id), queryFn: () => getConversation(id) });
        }
      }
    };
    const run = () => void prepare().catch(() => undefined);
    run();
    window.addEventListener("online", run);
    if (clubId) navigator.serviceWorker?.addEventListener("controllerchange", warmClub);
    return () => {
      active = false;
      window.removeEventListener("online", run);
      if (clubId) navigator.serviceWorker?.removeEventListener("controllerchange", warmClub);
    };
  }, [client, clubId, date, messages]);

  return null;
}
