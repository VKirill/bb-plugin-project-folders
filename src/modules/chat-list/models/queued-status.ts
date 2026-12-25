import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";

export const queueLabels = {
  "queued-failed": "Не удалось отправить сообщение из очереди",
  "queued-waiting": "Сообщение в очереди ждёт отправки",
} as const;

export type QueuedStatus = keyof typeof queueLabels;

export function queuedStatus(
  thread: Pick<PluginSidebarThread, "queuedWork" | "indicator">,
): QueuedStatus | null {
  // A running turn or an unread reply can take precedence over the queue indicator.
  if (thread.queuedWork === "failed" || thread.indicator === "queued-failed")
    return "queued-failed";
  if (thread.queuedWork === "waiting" || thread.indicator === "queued-waiting")
    return "queued-waiting";
  return null;
}
