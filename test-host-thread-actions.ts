// Imported straight from the module's compat file: this helper loads before
// `loadPluginApp`, and the module barrel pulls in SDK imports that the test
// harness has to install first.
import {
  threadActionGroups,
  type ThreadActionTargetSource,
  type ThreadMenuEntry,
} from "./src/modules/chat-list/thread-actions-compat";

/**
 * The thread actions bb and its bundled plugins register in a real install, in
 * menu order: bb's own rows (`bb--core`) and the push-notifications plugin's
 * "Notifications" choice list.
 *
 * `run` for bb's rows is a no-op here: the menu tests assert what the row shows
 * and that Rename hands off to the surface's own inline editor, not what bb
 * does once an action runs.
 */
export function hostThreadActions(
  thread: { id: string },
  { requestRename }: { requestRename: (threadId: string) => void },
): ThreadMenuEntry[] {
  const noop = async () => {};
  return [
    {
      key: "bb--core/copyLink",
      group: "1_open",
      action: { label: "Copy link", icon: "Copy", run: noop },
    },
    {
      key: "bb--core/pin",
      group: "1_state",
      action: { label: "Pin", icon: "Pin", run: noop },
    },
    {
      key: "bb--core/read",
      group: "1_state",
      action: { label: "Mark unread", icon: "Mail", run: noop },
    },
    {
      key: "push-notifications/notifications",
      group: "1_state",
      action: {
        label: "Notifications",
        icon: "BellDot",
        detail: "All activity",
        choices: {
          items: [
            { id: "default", label: "Same as default" },
            { id: "all", label: "All activity", selected: true },
            { id: "input-only", label: "Needs input only" },
            { id: "muted", label: "Muted" },
          ],
        },
        run: noop,
      },
    },
    {
      key: "bb--core/rename",
      group: "2_organize",
      action: {
        label: "Rename",
        icon: "Edit",
        run: async () => requestRename(thread.id),
      },
    },
    {
      key: "bb--core/regenerateTitle",
      group: "2_organize",
      action: { label: "Regenerate title", icon: "RotateCcw", run: noop },
    },
    {
      key: "bb--core/archive",
      group: "4_lifecycle",
      action: { label: "Archive", icon: "Archive", run: noop },
    },
    {
      key: "bb--core/delete",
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

/**
 * Teach the test host the thread-actions API. BB 0.51 grew it and the plugin
 * pins the 0.4.104 SDK, whose test harness predates it, so the harness runtime
 * — the object the plugin's compat module reads — gets the hook and the groups
 * here. Call it after `loadPluginApp`, which installs that runtime, and only in
 * the suites that assert the native menu; the rest exercise the fallback.
 */
export function installHostThreadActions(
  resolve: (
    thread: ThreadActionTargetSource,
    options: { requestRename?(threadId: string): void },
  ) => ThreadMenuEntry[] = (thread, options) =>
    hostThreadActions(thread, {
      requestRename: options.requestRename ?? (() => undefined),
    }),
): void {
  const host = globalThis as {
    __bbPluginRuntime?: { pluginSdkApp?: Record<string, unknown> };
  };
  const sdk = host.__bbPluginRuntime?.pluginSdkApp;
  if (sdk === undefined) {
    throw new Error("loadPluginApp has not installed the plugin runtime yet.");
  }
  sdk.experimental_useThreadActions = (
    thread: ThreadActionTargetSource,
    options = {},
  ) => resolve(thread, options);
  sdk.experimental_THREAD_ACTION_GROUPS = threadActionGroups();
}

/** Take the API away again, for the fallback menu BB before 0.51 gets. */
export function removeHostThreadActions(): void {
  const sdk = (
    globalThis as { __bbPluginRuntime?: { pluginSdkApp?: Record<string, unknown> } }
  ).__bbPluginRuntime?.pluginSdkApp;
  delete sdk?.experimental_useThreadActions;
  delete sdk?.experimental_THREAD_ACTION_GROUPS;
}