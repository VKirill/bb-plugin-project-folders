import { useMemo } from "react";
import {
  experimental_useThreadRequests,
  useBbNavigate,
  useRpc,
  useSdk,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server";
import { pfDebug } from "../../../shared/ui/debug-log";
import { showPluginError } from "../../../shared/ui/notify";

export interface ThreadCommands {
  open(threadId: string, options?: { split?: boolean }): void;
  openNewThread(
    options?: Parameters<ReturnType<typeof useBbNavigate>["toCompose"]>[0],
  ): void;
  rename(threadId: string, title: string): Promise<void>;
  setPinned(threadId: string, pinned: boolean): Promise<void>;
  setRead(threadId: string, read: boolean): Promise<void>;
  archive(threadId: string): Promise<void>;
  requestDelete(threadId: string): Promise<void>;
}

export function useThreadCommands(): ThreadCommands {
  const sdk = useSdk();
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const requests = experimental_useThreadRequests();

  return useMemo(
    () => ({
      open(threadId, options) {
        pfDebug("thread-commands", "open", {
          threadId,
          split: !!options?.split,
        });
        navigate.toThread(threadId, options);
      },
      openNewThread(options) {
        pfDebug("thread-commands", "openNewThread", {
          projectId: options?.projectId,
        });
        navigate.toCompose(options);
      },
      async rename(threadId, title) {
        pfDebug("thread-commands", "rename", { threadId });
        await sdk.threads.update({ threadId, title });
        // Automatic naming must not replace a typed title; the rename itself is done.
        void rpc.call("chat_title_typed", { threadId, title }).catch(() => {});
      },
      async setPinned(threadId, pinned) {
        pfDebug("thread-commands", pinned ? "pin" : "unpin", { threadId });
        try {
          if (pinned) await sdk.threads.pin({ threadId });
          else await sdk.threads.unpin({ threadId });
        } catch (error) {
          showPluginError(error);
        }
      },
      async setRead(threadId, read) {
        pfDebug("thread-commands", read ? "markRead" : "markUnread", {
          threadId,
        });
        try {
          if (read) await sdk.threads.markRead({ threadId });
          else await sdk.threads.markUnread({ threadId });
        } catch (error) {
          showPluginError(error);
        }
      },
      async archive(threadId) {
        pfDebug("thread-commands", "archive", { threadId });
        try {
          await requests.requestArchive([threadId]);
        } catch (error) {
          showPluginError(error);
        }
      },
      async requestDelete(threadId) {
        pfDebug("thread-commands", "requestDelete", { threadId });
        try {
          await requests.requestDelete([threadId]);
        } catch (error) {
          showPluginError(error);
        }
      },
    }),
    [sdk, rpc, navigate, requests],
  );
}
