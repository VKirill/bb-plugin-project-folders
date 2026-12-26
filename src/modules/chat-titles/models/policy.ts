export const MAX_ATTEMPTS = 3;
const MINUTE = 60_000;
/** Pause after the first and the second failure. The third one is final. */
const RETRY_DELAYS_MS = [5 * MINUTE, 30 * MINUTE];
/** What the plugin remembers about the title of one chat. */
export interface TitleRecord {
  threadId: string;
  /** The last title seen that the user did not type. */
  observed: string | null;
  /** The user owns this title: automatic naming leaves it alone. */
  manual: boolean;
  /** Automatic naming is finished for this chat. */
  done: boolean;
  /** The title this plugin wrote; null when there is nothing to undo. */
  written: string | null;
  previous: string | null;
  attempts: number;
  nextAttemptAt: number;
  lastError: string | null;
  failedAt: number;
}

export const newTitleRecord = (threadId: string): TitleRecord => ({
  threadId,
  observed: null,
  manual: false,
  done: false,
  written: null,
  previous: null,
  attempts: 0,
  nextAttemptAt: 0,
  lastError: null,
  failedAt: 0,
});

/** BB exposes no author for a first title, including header edits. */
export function observeTitle(
  record: TitleRecord,
  title: string | null,
): TitleRecord {
  if (record.manual || !title || title === record.observed) return record;
  return { ...record, observed: title, manual: true };
}

export function mayRename(record: TitleRecord, now: number): boolean {
  return (
    !record.manual &&
    !record.done &&
    record.attempts < MAX_ATTEMPTS &&
    now >= record.nextAttemptAt
  );
}

export function recordFailure(
  record: TitleRecord,
  error: string,
  now: number,
): TitleRecord {
  return {
    ...record,
    attempts: record.attempts + 1,
    nextAttemptAt: now + (RETRY_DELAYS_MS[record.attempts] ?? 0),
    lastError: error,
    failedAt: now,
  };
}

export function recordSuccess(
  record: TitleRecord,
  title: string,
  previous: string | null,
): TitleRecord {
  return {
    ...record,
    observed: title,
    done: true,
    ...(title === previous ? {} : { written: title, previous }),
    attempts: 0,
    nextAttemptAt: 0,
    lastError: null,
    failedAt: 0,
  };
}
