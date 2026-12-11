export const DELETE_FINALIZE_MAX_WAIT_MS = 24 * 60 * 60 * 1000;

export interface DeleteFinalizeRecord {
  readonly threadId: string;
  readonly firstAskedAt: number;
  readonly doneAt: number | null;
  readonly lastError: string | null;
}

export type DeleteFinalizeDecision =
  | {
      readonly action: "proceed";
      readonly reason: "disabled" | "not-exportable" | "done" | "timeout";
      readonly lastError?: string | null;
    }
  | {
      readonly action: "wait";
      readonly reason: "first-ask" | "pending";
      readonly isFirstAsk: boolean;
    };

export function decideDeleteFinalize(args: {
  readonly exportEnabled: boolean;
  readonly exportable: boolean;
  readonly record: DeleteFinalizeRecord | null;
  readonly now: number;
  readonly maxWaitMs?: number;
}): DeleteFinalizeDecision {
  const {
    exportEnabled,
    exportable,
    record,
    now,
    maxWaitMs = DELETE_FINALIZE_MAX_WAIT_MS,
  } = args;

  if (!exportEnabled) {
    return { action: "proceed", reason: "disabled" };
  }
  if (!exportable) {
    return { action: "proceed", reason: "not-exportable" };
  }
  if (record?.doneAt !== null && record?.doneAt !== undefined) {
    return { action: "proceed", reason: "done" };
  }
  if (record && now - record.firstAskedAt >= maxWaitMs) {
    return {
      action: "proceed",
      reason: "timeout",
      lastError: record.lastError,
    };
  }
  return {
    action: "wait",
    reason: record ? "pending" : "first-ask",
    isFirstAsk: !record,
  };
}
