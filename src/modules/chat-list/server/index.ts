import type Database from "better-sqlite3";
import type { BbPluginApi } from "@get-bb/plugin-sdk";
import {
  threadContextUsageRpc,
  threadContextUsageTag,
} from "../context-usage-contract";
import { threadFlagsRpc } from "../thread-flags-contract";
import { threadContextUsageHandlers } from "./handlers/thread-context-usage";
import { threadFlagsHandlers } from "./handlers/thread-flags";
import {
  makeThreadContextReader,
  type ThreadContextLogger,
  type ThreadContextSdk,
} from "./repositories/thread-context";
import { makeThreadFlagsRepository } from "./repositories/thread-flags";
import {
  makeThreadContextUsageService,
  serializeUsage,
  type ThreadContextUsageService,
} from "./services/thread-context-usage";
import { makeThreadFlagsService } from "./services/thread-flags";

export {
  threadContextUsageRpc,
  threadContextUsageTag,
} from "../context-usage-contract";
export {
  threadFlagsRpc,
  threadFlagsTag,
} from "../thread-flags-contract";

const ACTIVE_POLL_MS = 5000;
const RUNNING_STATUSES = new Set(["active", "starting", "stopping"]);

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function makeThreadContextUsageHandlers(
  threads: ThreadContextSdk,
  log?: ThreadContextLogger,
) {
  const service = makeThreadContextUsageService(
    makeThreadContextReader(threads, log),
  );
  return threadContextUsageHandlers(service);
}

export function createThreadFlagsModule(
  db: Database.Database,
  onChange: () => void,
) {
  const service = makeThreadFlagsService(
    makeThreadFlagsRepository(db),
    onChange,
  );
  return {
    contract: threadFlagsRpc,
    handlers: threadFlagsHandlers(service),
    removeForThread: (threadId: string) => service.removeForThread(threadId),
  };
}

export function createThreadContextUsageModule(bb: BbPluginApi) {
  const service: ThreadContextUsageService = makeThreadContextUsageService(
    makeThreadContextReader(bb.sdk.threads, bb.log),
  );
  const handlers = threadContextUsageHandlers(service);
  const activeThreads = new Set<string>();
  const wakeListeners = new Map<string, Set<() => void>>();

  const notifyWake = (threadId: string) => {
    const listeners = wakeListeners.get(threadId);
    if (!listeners) return;
    for (const wake of listeners) wake();
  };

  const registerWatchers = () => {
    bb.events.on("thread.active", ({ thread }) => {
      activeThreads.add(thread.id);
      notifyWake(thread.id);
    });
    for (const event of [
      "thread.idle",
      "thread.failed",
      "thread.archived",
      "thread.deleted",
    ] as const) {
      bb.events.on(event, ({ thread }) => {
        activeThreads.delete(thread.id);
        bb.rpc.experimental_invalidate([threadContextUsageTag(thread.id)]);
      });
    }

    bb.rpc.experimental_whileWatched(
      "thread_context_usage_many",
      async (read, signal) => {
        if (!("key" in read)) return;
        const threadId = read.key;
        bb.log.debug(
          `context-usage watch start ${JSON.stringify({ threadId })}`,
        );

        // If the plugin loaded while the thread was already running, probe once.
        if (
          !activeThreads.has(threadId) &&
          typeof bb.sdk.threads.get === "function"
        ) {
          try {
            const current = await bb.sdk.threads.get({ threadId });
            if (current && RUNNING_STATUSES.has(current.status)) {
              activeThreads.add(threadId);
            }
          } catch (error) {
            bb.log.debug(
              `context-usage status probe failed ${JSON.stringify({ threadId, error: String(error) })}`,
            );
          }
        }

        const waitForActive = (): Promise<void> => {
          if (signal.aborted || activeThreads.has(threadId)) {
            return Promise.resolve();
          }
          return new Promise((resolve) => {
            const wake = () => {
              cleanup();
              resolve();
            };
            const cleanup = () => {
              signal.removeEventListener("abort", wake);
              const set = wakeListeners.get(threadId);
              if (set) {
                set.delete(wake);
                if (set.size === 0) wakeListeners.delete(threadId);
              }
            };
            let set = wakeListeners.get(threadId);
            if (!set) {
              set = new Set();
              wakeListeners.set(threadId, set);
            }
            set.add(wake);
            signal.addEventListener("abort", wake, { once: true });
          });
        };

        try {
          while (!signal.aborted) {
            if (!activeThreads.has(threadId)) {
              await waitForActive();
              if (signal.aborted) break;
            }
            await abortableSleep(ACTIVE_POLL_MS, signal);
            if (signal.aborted || !activeThreads.has(threadId)) continue;
            const prev = service.lastSignature(threadId);
            const next = await service.readOne(threadId);
            const nextSig = serializeUsage(next);
            if (prev !== undefined && nextSig !== prev) {
              bb.rpc.experimental_invalidate([threadContextUsageTag(threadId)]);
            }
          }
        } finally {
          service.forget(threadId);
          bb.log.debug(
            `context-usage watch stop ${JSON.stringify({ threadId })}`,
          );
        }
      },
    );
  };

  return { contract: threadContextUsageRpc, handlers, registerWatchers };
}
