import { threadsToMarkRead } from "../../../../chat-list";

export function markFolderThreadsRead(
  setRead: (threadId: string, read: boolean) => Promise<void>,
  params: Parameters<typeof threadsToMarkRead>[0],
) {
  void Promise.allSettled(
    threadsToMarkRead(params).map((thread) => setRead(thread.id, true)),
  );
}
