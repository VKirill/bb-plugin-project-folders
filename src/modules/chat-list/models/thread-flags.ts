export type ThreadFlags = Readonly<Record<string, number>>;

export const EMPTY_THREAD_FLAGS: ThreadFlags = {};

export function isThreadFlagged(
  flags: ThreadFlags,
  threadId: string,
): boolean {
  return Object.hasOwn(flags, threadId);
}
