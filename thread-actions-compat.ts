/**
 * bb's thread-actions API (`experimental_useThreadActions` and the groups its
 * menus sort by) arrived with BB 0.51 / plugin SDK 0.6.39. The plugin also
 * installs on BB 0.43.0 and pins that older SDK in `package.json`, the way
 * `composer-compat.ts` does for the composer pickers, so the API is reached
 * through the runtime bb hands every plugin bundle —
 * `globalThis.__bbPluginRuntime.pluginSdkApp`, the same object the generated
 * bundle shim reads its own exports from — and feature-tested at call time.
 *
 * A host without the API gets `null` from `useThreadActions`, and the chat row
 * keeps the menu the plugin drew itself.
 */

/** One pickable value of an action that is a choice list, e.g. notifications. */
export interface ThreadActionChoice {
  id: string;
  label: string;
  icon?: string;
  selected?: boolean;
  disabled?: boolean;
}

/** A list of choices bb shows as a submenu (a drawer step on phones). */
export interface ThreadActionChoices {
  heading?: string;
  hint?: string;
  items: readonly ThreadActionChoice[];
}

/** One row of a thread menu, as bb and the installed plugins describe it. */
export interface ThreadMenuAction {
  label: string;
  /** Short second line, e.g. the current value of a choice list. */
  detail?: string;
  icon: string;
  variant?: "default" | "destructive";
  disabled?: boolean;
  choices?: ThreadActionChoices;
  /** Called with the picked choice's id for an action with `choices`. */
  run(value?: string): void | Promise<void>;
}

/** One evaluated action with the group bb sorts it into. */
export interface ThreadMenuEntry {
  /** `<owner>/<id>`, unique in the menu. */
  key: string;
  group: string;
  action: ThreadMenuAction;
}

/**
 * The thread fields bb evaluates its actions against. The 0.4.104 sidebar
 * payload lacks `pinnedAt`, `archivedAt`, `status` and the checkout `path`, so
 * they are optional here and filled from what the payload does have.
 */
export interface ThreadActionTargetSource {
  id: string;
  projectId: string;
  parentThreadId: string | null;
  sectionId: string | null;
  isUnread: boolean;
  isPinned?: boolean;
  isArchived?: boolean;
  updatedAt?: number;
  pinnedAt?: number | null;
  archivedAt?: number | null;
  status?: string;
  environment: { id: string | null; path?: string | null } | null;
}

/** The full target bb's actions read, from a 0.4.104-era thread payload. */
function actionTarget(source: ThreadActionTargetSource) {
  const stamp = source.updatedAt ?? Date.now();
  return {
    id: source.id,
    projectId: source.projectId,
    parentThreadId: source.parentThreadId,
    archivedAt:
      source.archivedAt ?? (source.isArchived === true ? stamp : null),
    pinnedAt: source.pinnedAt ?? (source.isPinned === true ? stamp : null),
    sectionId: source.sectionId,
    isUnread: source.isUnread,
    status: source.status ?? "idle",
    environment:
      source.environment?.id != null
        ? { id: source.environment.id, path: source.environment.path ?? null }
        : null,
  };
}

/** The groups bb's thread menus sort their rows into, first to last. */
export interface ThreadActionGroups {
  readonly open: string;
  readonly state: string;
  readonly organize: string;
  readonly settings: string;
  readonly lifecycle: string;
}

/** The group names documented for the API, for a host that predates them. */
const DOCUMENTED_GROUPS: ThreadActionGroups = {
  open: "1_open",
  state: "1_state",
  organize: "2_organize",
  settings: "3_settings",
  lifecycle: "4_lifecycle",
};

/** The slice of bb's plugin SDK runtime this module reads. */
interface ThreadActionsRuntime {
  experimental_useThreadActions?(
    thread: ReturnType<typeof actionTarget>,
    options: { requestRename?(threadId: string): void },
  ): readonly ThreadMenuEntry[];
  experimental_THREAD_ACTION_GROUPS?: ThreadActionGroups;
}

function runtime(): ThreadActionsRuntime | undefined {
  return (
    globalThis as {
      __bbPluginRuntime?: { pluginSdkApp?: ThreadActionsRuntime };
    }
  ).__bbPluginRuntime?.pluginSdkApp;
}

/** The group names to sort by: bb's own, or the documented ones before 0.51. */
export function threadActionGroups(): ThreadActionGroups {
  return runtime()?.experimental_THREAD_ACTION_GROUPS ?? DOCUMENTED_GROUPS;
}

/**
 * Every `"menu"` action bb and the installed plugins register for one thread,
 * in menu order, with `requestRename` wired to the surface that opened the
 * menu. `null` on a host without the API, i.e. before BB 0.51.
 */
export function useThreadActions(
  thread: ThreadActionTargetSource,
  options: { requestRename?(threadId: string): void } = {},
): readonly ThreadMenuEntry[] | null {
  const host = runtime();
  return typeof host?.experimental_useThreadActions === "function"
    ? // Called as a method: bb's hook reads its own store, not `this`, but a
      // detached call would be a silent break if that ever changes.
      host.experimental_useThreadActions(actionTarget(thread), options)
    : null;
}