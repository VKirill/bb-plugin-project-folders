import type { ReactNode } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import { t } from "../../../../i18n";
import type { ItemStyles } from "../../../../preferences";
import {
  filterVisibleRecentThreads,
  type SectionFolderRef,
} from "../models/section-visibility";

export const RECENT_CHATS_LIMIT = 30;
export const RECENT_CHATS_GROUP_KEY = "__pf_recent_chats__";

export interface RecentChatsViewProps {
  threads: readonly PluginSidebarThread[];
  folders: readonly SectionFolderRef[];
  bindings: Record<string, string>;
  places?: Record<string, string>;
  items: ItemStyles;
  showHidden: boolean;
  projectGroupMembers?: Readonly<Record<string, string>>;
  renderRows: (
    threads: readonly PluginSidebarThread[],
    group: string,
    limit: number,
  ) => ReactNode;
}

export function RecentChatsView({
  threads,
  folders,
  bindings,
  places,
  items,
  showHidden,
  projectGroupMembers,
  renderRows,
}: RecentChatsViewProps) {
  const visible = filterVisibleRecentThreads(threads, {
    folders,
    bindings,
    places,
    items,
    showHidden,
    projectGroupMembers,
  });

  if (visible.length === 0) {
    return <p className="pf-recent-empty">{t("Нет активных чатов")}</p>;
  }

  return (
    <div className="pf-recent-chats">
      {renderRows(visible, RECENT_CHATS_GROUP_KEY, RECENT_CHATS_LIMIT)}
    </div>
  );
}
