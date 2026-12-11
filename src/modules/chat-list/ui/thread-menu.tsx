import { Fragment, type ReactNode } from "react";
import type { PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "../../../../components/ui/dropdown-menu";
import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
import { threadActionLabel } from "../models/thread-action-label";
import {
  threadActionGroups,
  useThreadActions,
  type ThreadMenuEntry,
} from "../thread-actions-compat";

/**
 * The chat row's menu: every action bb and the installed plugins register for a
 * thread — copy link, pin, mark unread, notifications, rename, regenerate the
 * title, archive, delete — plus this plugin's "Move to section" and "File back
 * where it works" rows in bb's `organize` group.
 *
 * bb's list is empty until bb has loaded the thread, so the plugin's own rows
 * are always there and the menu is never blank. A host without the API gets
 * `fallback` instead.
 */
export function ThreadMenuItems({
  thread,
  onMove,
  onUnplace,
  requestRename,
  fallback,
}: {
  thread: PluginSidebarThread;
  onMove: (thread: PluginSidebarThread) => void;
  onUnplace?: () => void;
  requestRename: () => void;
  /** The rows a host without the thread-actions API gets instead. */
  fallback: ReactNode;
}) {
  const groups = threadActionGroups();
  const entries = useThreadActions(thread, {
    requestRename: () => requestRename(),
  });
  if (entries === null) return <>{fallback}</>;

  const own: ThreadMenuEntry[] = [
    {
      key: "project-folders:move-chat",
      group: groups.organize,
      action: {
        label: t("Переместить в подраздел…"),
        icon: "Folder",
        run: () => onMove(thread),
      },
    },
    ...(onUnplace
      ? [
          {
            key: "project-folders:unplace",
            group: groups.organize,
            action: {
              label: t("Вернуть в рабочую папку"),
              icon: "FolderSync",
              run: onUnplace,
            },
          },
        ]
      : []),
  ];
  const order = [
    groups.open,
    groups.state,
    groups.organize,
    groups.settings,
    groups.lifecycle,
  ];
  const rank = (group: string) => {
    const index = order.indexOf(group);
    return index === -1 ? order.length : index;
  };
  // bb hands the rows over in its own order, so a stable sort keeps each group
  // in it and only lifts the groups this plugin knows above the unknown ones.
  const rows = [...entries, ...own].sort(
    (left, right) => rank(left.group) - rank(right.group),
  );

  return (
    <>
      {rows.map((row, index) => {
        const previous = rows[index - 1];
        return (
          <Fragment key={row.key}>
            {previous !== undefined && previous.group !== row.group && (
              <DropdownMenuSeparator />
            )}
            {row.action.choices ? (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger disabled={row.action.disabled}>
                  <Icon name={row.action.icon} />
                  {threadActionLabel(row.key, row.action.label)}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuRadioGroup
                    value={
                      row.action.choices.items.find((item) => item.selected)
                        ?.id ?? ""
                    }
                    onValueChange={(value) => {
                      if (row.action.disabled === true) return;
                      void row.action.run(value);
                    }}
                  >
                    {row.action.choices.items.map((item) => (
                      <DropdownMenuRadioItem
                        key={item.id}
                        value={item.id}
                        disabled={
                          row.action.disabled === true || item.disabled === true
                        }
                      >
                        {threadActionLabel(row.key, item.label)}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : (
              <DropdownMenuItem
                variant={row.action.variant}
                disabled={row.action.disabled}
                onSelect={() => void row.action.run()}
              >
                <Icon name={row.action.icon} />
                {threadActionLabel(row.key, row.action.label)}
                {row.action.detail !== undefined && (
                  <span className="pf-menu-detail">{row.action.detail}</span>
                )}
              </DropdownMenuItem>
            )}
          </Fragment>
        );
      })}
    </>
  );
}