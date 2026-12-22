import type { ThreadFlags } from "../../models/thread-flags";
import type { ThreadFlagsRepository } from "../repositories/thread-flags";

export interface ThreadFlagsService {
  list(): ThreadFlags;
  set(threadIds: readonly string[], flagged: boolean): void;
  removeForThread(threadId: string): void;
}

export function makeThreadFlagsService(
  repository: ThreadFlagsRepository,
  onChange: () => void,
): ThreadFlagsService {
  return {
    list() {
      return repository.list();
    },
    set(threadIds, flagged) {
      if (repository.set(threadIds, flagged) > 0) onChange();
    },
    removeForThread(threadId) {
      if (repository.remove(threadId)) onChange();
    },
  };
}
