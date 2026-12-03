import type { statusLabels } from "../../../../thread-status";

export type ThreadStatus = keyof typeof statusLabels;

export type StatusIconBranch = {
  expanded: boolean;
  summary: {
    attention: "failed" | "waiting" | null;
    busy: boolean;
    unread: boolean;
  } | null;
};

const STATUS_RANK = { inactive: 0, unread: 1, working: 2, waiting: 3, failed: 4 } as const;

export function statusForIcon(ownStatus: ThreadStatus, branch?: StatusIconBranch): ThreadStatus {
  // A branch can report hidden descendants even while some are visible.
  if (!branch?.summary || branch.expanded) return ownStatus;

  const { attention, busy, unread } = branch.summary;
  const hiddenStatus = attention ?? (busy ? "working" : unread ? "unread" : "inactive");
  return STATUS_RANK[hiddenStatus] > STATUS_RANK[ownStatus] ? hiddenStatus : ownStatus;
}
