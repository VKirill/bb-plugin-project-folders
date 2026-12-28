import { useMemo } from "react";
import {
  experimental_THREAD_ACTION_GROUPS,
  experimental_useRpcQuery,
  experimental_useSidebarThreads,
  useRpc,
  type PluginAppBuilder,
  type PluginRpcClient,
} from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../../../../server";
import { t, useLanguage } from "../../../../i18n";
import { showPluginError } from "../../../shared/ui/notify";
import { showSidebarNotice } from "../../sidebar-actions/ui/notice-store";
import { chatTitlesRpc } from "../contract";

interface TitleActionData {
  enabled: boolean;
  hasModel: boolean;
  undo: Readonly<Record<string, string>>;
  titles: ReadonlyMap<string, string | null>;
  rpc: PluginRpcClient<typeof rpcContract>;
  /** Changing the language refreshes the localized menu labels. */
  lang: string;
}

function useTitleData(): TitleActionData {
  const lang = useLanguage();
  const rpc = useRpc<typeof rpcContract>();
  const { threads } = experimental_useSidebarThreads();
  const { data } = experimental_useRpcQuery({
    contract: chatTitlesRpc,
    method: "chat_titles_get",
    input: { threadIds: threads.map(({ id }) => id) },
  });
  const titles = useMemo(
    () => new Map(threads.map((thread) => [thread.id, thread.title])),
    [threads],
  );
  return {
    enabled: data?.config.enabled ?? false,
    hasModel: !!data?.config.model,
    undo: data?.undo ?? {},
    titles,
    rpc,
    lang,
  };
}

/** "Name from the conversation" and "Restore previous name". */
export function registerTitleActions(app: PluginAppBuilder): void {
  if (typeof app.slots.experimental_threadAction !== "function") return;
  const group = experimental_THREAD_ACTION_GROUPS.organize;

  app.slots.experimental_threadAction<TitleActionData>({
    id: "generate-title",
    title: t("Назвать по переписке"),
    icon: "AiContentGenerator01",
    group,
    order: 60,
    useData: useTitleData,
    item({ thread, data }) {
      if (!data.enabled || !data.hasModel || thread.isHidden) return null;
      return {
        label: t("Назвать по переписке"),
        icon: "AiContentGenerator01",
        async run() {
          showSidebarNotice(t("Придумываю название…"), 0);
          try {
            const { title, changed } = await data.rpc.call(
              "chat_title_generate",
              { threadId: thread.id },
            );
            showSidebarNotice(
              changed && title
                ? t("Новое название: {title}").replace("{title}", () => title)
                : t("Название осталось прежним"),
            );
          } catch (error) {
            showSidebarNotice("");
            showPluginError(error);
          }
        },
      };
    },
  });

  app.slots.experimental_threadAction<TitleActionData>({
    id: "restore-title",
    title: t("Вернуть прежнее название"),
    icon: "ArrowTurnBackward",
    group,
    order: 61,
    useData: useTitleData,
    item({ thread, data }) {
      const written = data.undo[thread.id];
      if (written === undefined) return null;
      // Renamed since then: there is nothing of ours to take back.
      if (data.titles.has(thread.id) && data.titles.get(thread.id) !== written)
        return null;
      return {
        label: t("Вернуть прежнее название"),
        icon: "ArrowTurnBackward",
        async run() {
          try {
            await data.rpc.call("chat_title_restore", { threadId: thread.id });
          } catch (error) {
            showPluginError(error);
          }
        },
      };
    },
  });
}
