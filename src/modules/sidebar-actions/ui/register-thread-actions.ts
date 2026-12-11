import { useMemo } from "react";
import {
  experimental_THREAD_ACTION_GROUPS,
  experimental_copyToClipboard,
  experimental_useActiveComposer,
  experimental_useSidebarThreads,
  useBbContext,
  useComposers,
  type PluginAppBuilder,
  type PluginComposerApi,
  type PluginSidebarThread,
  type PluginThreadActionTarget,
} from "@get-bb/plugin-sdk/app";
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

interface InsertActionData {
  byId: ReadonlyMap<string, PluginSidebarThread>;
  activeComposer: PluginComposerApi | null;
  composers: readonly PluginComposerApi[];
  activeThreadId: string | null;
  lang: string;
}

function pickTargetComposer(
  contextComposer: PluginComposerApi | null,
  data: InsertActionData,
): PluginComposerApi | null {
  const preferred = contextComposer ?? data.activeComposer ?? null;
  if (data.activeThreadId) {
    if (
      preferred &&
      preferred.scope.kind !== "new-thread"
    ) {
      return preferred;
    }
    const matchingOpenThread = data.composers.find(
      (item) =>
        item.scope.kind === "thread" &&
        item.scope.threadId === data.activeThreadId,
    );
    if (matchingOpenThread) return matchingOpenThread;
    const anyThreadComposer = data.composers.find(
      (item) => item.scope.kind === "thread",
    );
    if (anyThreadComposer) return anyThreadComposer;
  }
  return preferred ?? data.composers[0] ?? null;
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

function insertThreadRefs(
  targets: readonly PluginThreadActionTarget[],
  contextComposer: PluginComposerApi | null,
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
    activeThreadId: data.activeThreadId,
    composersCount: data.composers.length,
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
      const composers = hasRuntimeMember("useComposers") ? useComposers() : [];
      const bbContext = hasRuntimeMember("useBbContext")
        ? useBbContext()
        : null;
      const byId = useMemo(
        () => new Map(threads.map((thread) => [thread.id, thread])),
        [threads],
      );
      return {
        byId,
        activeComposer,
        composers,
        activeThreadId: bbContext?.threadId ?? null,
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
}
