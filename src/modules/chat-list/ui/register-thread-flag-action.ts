import {
  experimental_THREAD_ACTION_GROUPS,
  useRpc,
  type PluginAppBuilder,
  type PluginRpcClient,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server";
import { t, useLanguage } from "../../../../i18n";
import { pfDebug } from "../../../shared/ui/debug-log";
import { showPluginError } from "../../../shared/ui/notify";
import { isThreadFlagged, type ThreadFlags } from "../models/thread-flags";
import { THREAD_FLAG_WRITE_LIMIT } from "../thread-flags-contract";
import { THREAD_FLAG_ICON } from "./thread-flag-icon";
import { useThreadFlags } from "./use-thread-flags";

interface FlagActionData {
  flags: ThreadFlags;
  ready: boolean;
  rpc: PluginRpcClient<typeof rpcContract>;
  /** Changing the language refreshes the localized menu labels. */
  lang: string;
}

async function writeThreadFlags(
  rpc: PluginRpcClient<typeof rpcContract>,
  threadIds: readonly string[],
  flagged: boolean,
): Promise<void> {
  const ids = [...new Set(threadIds)];
  if (ids.length === 0) return;
  pfDebug("thread-flag", flagged ? "set" : "clear", {
    count: ids.length,
  });
  try {
    for (let offset = 0; offset < ids.length; offset += THREAD_FLAG_WRITE_LIMIT) {
      await rpc.call("thread_flag_set", {
        threadIds: ids.slice(offset, offset + THREAD_FLAG_WRITE_LIMIT),
        flagged,
      });
    }
  } catch (error) {
    showPluginError(error);
  }
}

/** "Waiting for review" flag action, registered by the chat-list module. */
export function registerThreadFlagAction(app: PluginAppBuilder): void {
  if (typeof app.slots.experimental_threadAction !== "function") return;

  app.slots.experimental_threadAction<FlagActionData>({
    id: "flag-thread",
    title: t("Поставить флажок"),
    icon: THREAD_FLAG_ICON,
    group: experimental_THREAD_ACTION_GROUPS.state,
    order: 45,
    useData() {
      const lang = useLanguage();
      const { flags, ready } = useThreadFlags();
      const rpc = useRpc<typeof rpcContract>();
      return { flags, ready, rpc, lang };
    },
    item({ thread, data }) {
      if (!data.ready) return null;
      const flagged = isThreadFlagged(data.flags, thread.id);
      return {
        label: t(flagged ? "Снять флажок" : "Поставить флажок"),
        icon: THREAD_FLAG_ICON,
        run: () => writeThreadFlags(data.rpc, [thread.id], !flagged),
      };
    },
    experimental_bulkItem({ threads, data }) {
      if (!data.ready) return null;
      const allFlagged =
        threads.length > 0 &&
        threads.every((thread) => isThreadFlagged(data.flags, thread.id));
      const targetFlagged = !allFlagged;
      const affectedIds = threads
        .filter(
          (thread) =>
            isThreadFlagged(data.flags, thread.id) !== targetFlagged,
        )
        .map((thread) => thread.id);
      return {
        label: t(targetFlagged ? "Поставить флажок" : "Снять флажок"),
        icon: THREAD_FLAG_ICON,
        run: () => writeThreadFlags(data.rpc, affectedIds, targetFlagged),
      };
    },
  });
}
