import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";

export const statusLabels = {
  failed: "Сбой",
  waiting: "Нужно ваше внимание",
  working: "Работает",
  unread: "Непрочитано",
  inactive: "Неактивен",
} as const;

/** Return the status encoded by BB's indicator before activity overrides it. */
export function statusForIndicator(
  indicator: PluginSidebarThread["indicator"],
): keyof typeof statusLabels | null {
  switch (indicator) {
    case "unread-error":
      return "failed";
    case "waiting-for-input":
      return "waiting";
    case "runtime":
    case "workflow":
    case "background-agent":
    case "background-command":
    case "plan-mode":
    case "goal":
      return "working";
    case "unread-success":
      return "unread";
    default:
      return null;
  }
}

/** Match BB's explicit attention indicators before broader runtime activity. */
export function threadStatus(thread: Pick<PluginSidebarThread,
  "indicator" | "hasPendingInteraction" | "isUnread" | "activity"
>): keyof typeof statusLabels {
  const indicatorStatus = statusForIndicator(thread.indicator);
  if (indicatorStatus === "failed") return "failed";
  if (indicatorStatus === "waiting" || thread.hasPendingInteraction)
    return "waiting";
  if (indicatorStatus === "working"
    || Object.values(thread.activity).some((count) => count > 0))
    return "working";
  return indicatorStatus === "unread" || thread.isUnread ? "unread" : "inactive";
}
