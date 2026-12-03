import type { IconName } from "./components/ui/icon";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";

export const statusLabels = {
  failed: "Сбой",
  waiting: "Нужно ваше внимание",
  working: "Работает",
  unread: "Непрочитано",
  inactive: "Неактивен",
} as const;

/** Row icons for the "provider and status icon" display, section-icon set. */
export const statusIcons = {
  failed: "CircleX",
  waiting: "AlertTriangle",
  working: "Refresh01",
  unread: "CircleCheck",
} as const satisfies Record<
  Exclude<keyof typeof statusLabels, "inactive">,
  IconName
>;

/** Match BB's explicit attention indicators before broader runtime activity. */
export function threadStatus(thread: Pick<PluginSidebarThread,
  "indicator" | "hasPendingInteraction" | "isUnread" | "activity"
>): keyof typeof statusLabels {
  if (thread.indicator === "unread-error") return "failed";
  if (thread.indicator === "waiting-for-input" || thread.hasPendingInteraction)
    return "waiting";
  if (["runtime", "workflow", "background-agent", "background-command", "plan-mode", "goal"].includes(thread.indicator)
    || Object.values(thread.activity).some((count) => count > 0))
    return "working";
  return thread.indicator === "unread-success" || thread.isUnread ? "unread" : "inactive";
}

/** A folded branch parent wears the worst of its own and its children's statuses. */
const statusRank = { failed: 4, waiting: 3, working: 2, unread: 1 } as const;
export type ConcreteStatus = Exclude<keyof typeof statusLabels, "inactive">;

export function worstStatus(
  a: ConcreteStatus | null,
  b: ConcreteStatus | null,
): ConcreteStatus | null {
  if (!a) return b;
  if (!b) return a;
  return statusRank[a] >= statusRank[b] ? a : b;
}
