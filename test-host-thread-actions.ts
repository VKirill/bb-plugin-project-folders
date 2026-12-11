import type { PluginThreadActionEntry } from "@get-bb/plugin-sdk/app";

/**
 * The thread actions bb and its bundled plugins register in a real install, in
 * menu order. The test harness returns an empty list unless `loadPluginApp`
 * gets a `threadActions` resolver, so every suite that renders the chat row
 * menu passes this one: it stands in for the host (`bb--core`) actions and the
 * push-notifications plugin's "Notifications" choice list.
 *
 * `run` for the host actions is a no-op here: the menu tests assert what the
 * row shows and that Rename hands off to the surface's own inline editor, not
 * what bb does once an action runs.
 */
export function hostThreadActions(
  thread: { id: string },
  { requestRename }: { requestRename: (threadId: string) => void },
): PluginThreadActionEntry[] {
  const noop = async () => {};
  return [
    {
      key: "bb--core/copyLink",
      pluginId: "bb--core",
      group: "1_open",
      action: { label: "Copy link", icon: "Copy", run: noop },
    },
    {
      key: "bb--core/pin",
      pluginId: "bb--core",
      group: "1_state",
      action: { label: "Pin", icon: "Pin", run: noop },
    },
    {
      key: "bb--core/read",
      pluginId: "bb--core",
      group: "1_state",
      action: { label: "Mark unread", icon: "Mail", run: noop },
    },
    {
      key: "push-notifications/notifications",
      pluginId: "push-notifications",
      group: "1_state",
      action: {
        label: "Notifications",
        icon: "BellDot",
        detail: "All messages",
        choices: {
          items: [
            { id: "all", label: "All messages", selected: true },
            { id: "input-only", label: "Only when input is needed" },
            { id: "muted", label: "Muted" },
          ],
        },
        run: noop,
      },
    },
    {
      key: "bb--core/rename",
      pluginId: "bb--core",
      group: "2_organize",
      action: {
        label: "Rename",
        icon: "Edit",
        run: async () => requestRename(thread.id),
      },
    },
    {
      key: "bb--core/regenerateTitle",
      pluginId: "bb--core",
      group: "2_organize",
      action: { label: "Regenerate title", icon: "RotateCcw", run: noop },
    },
    {
      key: "bb--core/archive",
      pluginId: "bb--core",
      group: "4_lifecycle",
      action: { label: "Archive", icon: "Archive", run: noop },
    },
    {
      key: "bb--core/delete",
      pluginId: "bb--core",
      group: "4_lifecycle",
      action: {
        label: "Delete",
        icon: "Trash2",
        variant: "destructive",
        run: noop,
      },
    },
  ];
}