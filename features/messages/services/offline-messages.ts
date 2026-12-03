import type { DehydratedState } from "@tanstack/react-query";

import type { Conversation, MessageThread } from "../types/message-types";

const OFFLINE_THREAD_LIMIT = 5;
const OFFLINE_MESSAGE_LIMIT = 30;
const MAX_AGE = 48 * 60 * 60 * 1000;

type SavedQuery = DehydratedState["queries"][number];

export function isMessageQuery(key: readonly unknown[]) {
  return key[0] === "messages" && (key[1] === "threads" || key[1] === "conversation");
}

export function recentMessageThreads(threads: MessageThread[]) {
  return threads.filter(thread => !thread.isArchived).slice(0, OFFLINE_THREAD_LIMIT);
}

/** Persist a short, text-only copy. Original online query data stays intact. */
export function limitOfflineMessages(queries: SavedQuery[]): SavedQuery[] {
  const inbox = queries.find(({ queryKey }) => isMessageQuery(queryKey) && queryKey[1] === "threads");
  const recent = inbox && Date.now() - inbox.state.dataUpdatedAt < MAX_AGE && Array.isArray(inbox.state.data)
    ? recentMessageThreads(inbox.state.data as MessageThread[])
    : undefined;
  const ids = new Set(recent?.map(thread => thread.counterpartId));

  return queries.flatMap(query => {
    if (!isMessageQuery(query.queryKey)) return [query];
    if (!recent) return [];
    if (query === inbox) {
      return [{ ...query, state: { ...query.state, data: recent.map(thread => ({ ...thread, avatarUrl: null })) } }];
    }
    if (!ids.has(query.queryKey[2] as string) || Date.now() - query.state.dataUpdatedAt >= MAX_AGE) return [];
    const conversation = query.state.data as Conversation | undefined;
    if (!conversation) return [];
    return [{ ...query, state: { ...query.state, data: {
      ...conversation,
      plans: conversation.plans.slice(0, 15),
      messages: conversation.messages.slice(-OFFLINE_MESSAGE_LIMIT).map(message => ({
        ...message, mediaUrl: null, mediaName: null, authorAvatarUrl: null,
      })),
    } } }];
  });
}
