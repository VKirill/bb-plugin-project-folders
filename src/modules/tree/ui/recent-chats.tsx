import type { ReactNode } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { buildChatTree, type ChatNode } from "../../../../chat-tree";
import { projectKey, type ItemStyles } from "../../../../preferences";

const RECENT_CHAT_LIMIT = 30;
const RECENT_GROUP_KEY = "sidebar:recent";

export function RecentChats({
  threads,
  items,
  showHidden,
  renderRows,
}: {
  threads: readonly PluginSidebarThread[];
  items: ItemStyles;
  showHidden: boolean;
  renderRows: (
    roots: ChatNode<PluginSidebarThread>[],
    group: string,
    limit: number,
    total: number,
  ) => ReactNode;
}) {
  const visible = threads.filter((chat) =>
    !chat.isArchived && (showHidden || items[projectKey(chat.projectId)]?.hidden !== true),
  );
  return renderRows(
    buildChatTree(visible, "activity", "recent-first"),
    RECENT_GROUP_KEY,
    RECENT_CHAT_LIMIT,
    visible.length,
  );
}
