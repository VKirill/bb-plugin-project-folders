import { useMemo } from "react";
import {
  experimental_THREAD_ACTION_GROUPS,
  experimental_copyToClipboard,
  experimental_useActiveComposer,
  experimental_useSidebarThreads,
  useRpc,
  type PluginAppBuilder,
  type PluginComposerApi,
  type PluginRpcClient,
  type PluginSidebarThread,
  type PluginThreadActionTarget,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server";
import { t, useLanguage } from "../../../../i18n";
import { pfDebug } from "../../../shared/ui/debug-log";
import { showPluginError } from "../../../shared/ui/notify";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import {
  buildThreadMentionParts,
  threadRefText,
  type ThreadRefTarget,
} from "../models/thread-refs";
import { showSidebarNotice } from "./notice-store";
import {
  isThreadFlagged,
  THREAD_FLAG_ICON,
  THREAD_FLAG_WRITE_LIMIT,
  useThreadFlags,
  type ThreadFlags,
} from "../../chat-list";

interface InsertActionData {
  byId: ReadonlyMap<string, PluginSidebarThread>;
  activeComposer: PluginComposerApi | null;
  lang: string;
}

interface FlagActionData {
  flags: ThreadFlags;
  ready: boolean;
  rpc: PluginRpcClient<typeof rpcContract>;
  /** Changing the language refreshes the localized menu labels. */
  lang: string;
}

function pickTargetComposer(
  contextComposer: PluginComposerApi | null | undefined,
  data: InsertActionData,
): PluginComposerApi | null {
  // In BB 0.51–0.52, thread-action `context.composer` is memoized when the
  // collector mounts (often stale `null`), whereas `experimental_useActiveComposer()`
  // subscribes live to the focused surface's composer (`null` when the focused
  // pane has none). Prefer an explicit non-null context composer, else live hook.
  return contextComposer ?? data.activeComposer ?? null;
}

function toRefTargets(
  targets: readonly PluginThreadActionTarget[],
  byId: ReadonlyMap<string, PluginSidebarThread>,
): ThreadRefTarget[] {
  return targets.map((target) => {
    const live = byId.get(target.id);
    return {
      id: target.id,
      projectId: target.projectId || live?.projectId || null,
      title: live?.title ?? null,
      titleFallback: live?.titleFallback ?? null,
    };
  });
}

async function copyThreadRefs(ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  pfDebug("thread-ref", "copy", { count: ids.length, composer: false });
  try {
    const ok = await experimental_copyToClipboard({ text: threadRefText(ids) });
    if (ok) {
      showSidebarNotice(
        t("Скопировано: {n}").replace("{n}", String(ids.length)),
      );
    } else {
      showPluginError(t("Не удалось скопировать в буфер обмена"));
    }
  } catch (error) {
    showPluginError(error, "Не удалось скопировать в буфер обмена");
  }
}

function insertPlainFallback(
  composer: PluginComposerApi,
  text: string,
): void {
  try {
    composer.insert(text, { at: "cursor" });
  } catch {
    composer.insert(text, { at: "end" });
  }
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

function insertThreadRefs(
  targets: readonly PluginThreadActionTarget[],
  contextComposer: PluginComposerApi | null | undefined,
  data: InsertActionData,
): void {
  if (targets.length === 0) return;
  const composer = pickTargetComposer(contextComposer, data);
  pfDebug("thread-ref", "insert", {
    count: targets.length,
    composer: Boolean(composer),
    composerKey: composer?.key ?? null,
    composerScopeKind: composer?.scope.kind ?? null,
    composerThreadId:
      composer?.scope.kind === "thread" ? composer.scope.threadId : null,
  });
  if (!composer) {
    showSidebarNotice(
      t("Откройте чат или поле ввода, чтобы вставить ссылку"),
    );
    return;
  }

  const refTargets = toRefTargets(targets, data.byId);
  const parts = buildThreadMentionParts(refTargets);
  try {
    try {
      composer.insert(parts, { at: "cursor" });
    } catch {
      composer.insert(parts, { at: "end" });
    }
    composer.focus();
  } catch (error) {
    pfDebug("thread-ref", "insert-fallback", {
      count: targets.length,
      error: error instanceof Error ? error.message : String(error),
    });
    const fallbackText = threadRefText(targets.map((target) => target.id));
    try {
      insertPlainFallback(composer, fallbackText);
      composer.focus();
    } catch (fallbackError) {
      pfDebug("thread-ref", "insert-failed", {
        count: targets.length,
        error:
          fallbackError instanceof Error
            ? fallbackError.message
            : String(fallbackError),
      });
      showPluginError(fallbackError);
    }
  }
}

export function registerSidebarThreadActions(app: PluginAppBuilder): void {
  if (typeof app.slots.experimental_threadAction !== "function") return;

  app.slots.experimental_threadAction({
    id: "copy-thread-ref",
    title: t("Скопировать @thread:ID"),
    icon: "Copy",
    group: experimental_THREAD_ACTION_GROUPS.open,
    order: 40,
    useData() {
      return useLanguage();
    },
    item({ thread }) {
      return {
        label: t("Скопировать @thread:ID"),
        icon: "Copy",
        run: () => copyThreadRefs([thread.id]),
      };
    },
    experimental_bulkItem({ threads }) {
      const ids = threads.map((thread) => thread.id);
      return {
        label: t("Скопировать @thread:ID"),
        icon: "Copy",
        run: () => copyThreadRefs(ids),
      };
    },
  });

  app.slots.experimental_threadAction<InsertActionData>({
    id: "insert-thread-ref",
    title: t("Вставить в текущий чат"),
    icon: "MessageSquarePlus",
    group: experimental_THREAD_ACTION_GROUPS.open,
    order: 41,
    useData() {
      const lang = useLanguage();
      const { threads } = experimental_useSidebarThreads();
      const activeComposer = hasRuntimeMember("experimental_useActiveComposer")
        ? experimental_useActiveComposer()
        : null;
      const byId = useMemo(
        () => new Map(threads.map((thread) => [thread.id, thread])),
        [threads],
      );
      return {
        byId,
        activeComposer,
        lang,
      };
    },
    item({ thread, composer, data }) {
      return {
        label: t("Вставить в текущий чат"),
        icon: "MessageSquarePlus",
        run: () => insertThreadRefs([thread], composer, data),
      };
    },
    experimental_bulkItem({ threads, composer, data }) {
      return {
        label: t("Вставить в текущий чат"),
        icon: "MessageSquarePlus",
        run: () => insertThreadRefs(threads, composer, data),
      };
    },
  });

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
