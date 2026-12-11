export const DELETE_FINALIZE_MAX_WAIT_MS = 24 * 60 * 60 * 1000;

export interface DeleteFinalizeRecord {
  readonly threadId: string;
  readonly firstAskedAt: number;
  readonly doneAt: number | null;
  readonly lastError: string | null;
  readonly deletedAt?: number | null;
  readonly exportedUpdatedAt?: number | null;
}

export type DeleteFinalizeDecision =
  | {
      readonly action: "proceed";
      readonly reason: "disabled" | "not-exportable" | "done";
    }
  | {
      readonly action: "wait";
      readonly reason: "first-ask" | "pending" | "unverified" | "timeout";
      readonly isFirstAsk: boolean;
      readonly lastError?: string | null;
    };

export function decideDeleteFinalize(args: {
  readonly exportEnabled: boolean;
  readonly exportable: boolean;
  readonly record: DeleteFinalizeRecord | null;
  readonly now: number;
  readonly maxWaitMs?: number;
  readonly lookupVerified?: boolean;
  readonly lookupError?: string | null;
}): DeleteFinalizeDecision {
  const {
    exportEnabled,
    exportable,
    record,
    now,
    maxWaitMs = DELETE_FINALIZE_MAX_WAIT_MS,
    lookupVerified = true,
    lookupError = null,
  } = args;

  if (!exportEnabled) {
    return { action: "proceed", reason: "disabled" };
  }
  if (!exportable) {
    return { action: "proceed", reason: "not-exportable" };
  }
  if (record?.doneAt !== null && record?.doneAt !== undefined) {
    if (!lookupVerified) {
      if (now - record.firstAskedAt >= maxWaitMs) {
        return {
          action: "wait",
          reason: "timeout",
          isFirstAsk: false,
          lastError: lookupError ?? record.lastError,
        };
      }
      return {
        action: "wait",
        reason: "unverified",
        isFirstAsk: false,
        lastError: lookupError ?? record.lastError,
      };
    }
    return { action: "proceed", reason: "done" };
  }
  if (record && now - record.firstAskedAt >= maxWaitMs) {
    return {
      action: "wait",
      reason: "timeout",
      isFirstAsk: false,
      lastError: record.lastError,
    };
  }
  return {
    action: "wait",
    reason: record ? "pending" : "first-ask",
    isFirstAsk: !record,
    lastError: record?.lastError ?? null,
  };
}
