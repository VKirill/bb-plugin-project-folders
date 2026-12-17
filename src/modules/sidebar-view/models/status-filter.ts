import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { threadStatus } from "../../../../thread-status";

export type StatusFilter = { working: boolean; unread: boolean };

export function matchesStatus(
  thread: PluginSidebarThread,
  { working, unread }: StatusFilter,
): boolean {
  if (!working && !unread) return true;
  if (
    unread &&
    (thread.isUnread ||
      thread.indicator === "unread-success" ||
      thread.indicator === "unread-error")
  )
    return true;
  if (!working) return false;

  // BB can report a busy runtime even while it is blocked on user input.
  const status = threadStatus(thread);
  return (
    status === "working" ||
    (status !== "waiting" &&
      status !== "failed" &&
      (thread.status === "starting" ||
        thread.status === "active" ||
        thread.status === "stopping"))
  );
}
