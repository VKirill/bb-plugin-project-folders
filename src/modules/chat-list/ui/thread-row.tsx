import { useEffect, useMemo, useRef, useState } from "react";
import {
  ThreadTitle,
  experimental_THREAD_ACTION_GROUPS,
  experimental_ThreadRowMetadata as ThreadRowMetadata,
  experimental_ProviderIcon as ProviderIcon,
  experimental_useSidebarThreadSplit,
  useSidebarThreadDraft,
  useSidebarThreadRowStatus,
  useSidebarThreadShortcut,
  type ExperimentalProviderIconProps,
  type PluginSidebarThread,
  type PluginThreadActionsInlineItem,
} from "@get-bb/plugin-sdk/app";
import type { branchSummary } from "../../../../chat-tree";
import { Button } from "../../../../components/ui/button";
import { useIsCompactViewport } from "../../../../components/ui/hooks/use-compact-viewport";
import { Icon } from "../../../../components/ui/icon";
import { Input } from "../../../../components/ui/input";
import { errorText } from "../../../../error-text";
import { t, useLanguage } from "../../../../i18n";
import { pfDebug } from "../../../shared/ui/debug-log";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import {
  statusForIndicator,
  statusLabels,
  threadStatus,
} from "../../../../thread-status";
import { useThreadCommands } from "../../sidebar-actions";
import { SplitMiniMap } from "./split-mini-map";
import {
  LocalizedThreadActionsContextMenu,
  LocalizedThreadActionsMenu,
} from "./thread-action-menu";
import { ThreadStatusIcon } from "./thread-status-icon";
import { queuedStatus, QueueGlyph } from "./queued-status";
import { THREAD_FLAG_ICON } from "./thread-flag-icon";

export interface ThreadRowProps {
  thread: PluginSidebarThread;
  active: string | null;
  selected: boolean;
  /** Selected threads in list order when this row is part of a 2+ selection. */
  bulkTargets?: readonly PluginSidebarThread[];
  /** The chat is marked by the plugin to come back to later. */
  flagged?: boolean;
  /** True while a pointer drag is active. */
  dragging?: boolean;
  dropPosition?: "before" | "after";
  onRowPointerDown?: (
    event: React.PointerEvent<HTMLElement>,
    thread: PluginSidebarThread,
  ) => void;
  shouldSuppressClick?: () => boolean;
  onSelectClick: (
    thread: PluginSidebarThread,
    event: React.MouseEvent<HTMLAnchorElement>,
  ) => void;
  onNavigate: () => void;
  onMove: (threads: readonly PluginSidebarThread[]) => void;
  /** Present while this chat is filed somewhere it does not work. */
  onUnplace?: () => void;
  /** Present in bulk mode when at least one selected chat is hand-filed. */
  onBulkUnplace?: () => void;
  onClearSelection?: () => void;
  /** The section the chat actually works in, shown when it sits elsewhere. */
  worksIn?: { label: string; path: string };
  threadDisplay: "classic" | "provider-status" | "provider-status-icon";
  showRowMetadata?: boolean;
  provider?: ExperimentalProviderIconProps["provider"] & {
    displayName: string;
  };
  /** Set on a chat that has chats below it. `summary` is present while collapsed. */
  branch?: {
    expanded: boolean;
    onToggle: () => void;
    summary: ReturnType<typeof branchSummary> | null;
  };
  /** The list contains chat branches, so rows use the tighter status layout. */
  nested: boolean;
  /** Keep leaves aligned with their expandable siblings at every depth. */
  reserveBranchToggle: boolean;
}

export function ThreadRow({
  thread,
  active,
  selected,
  flagged = false,
  bulkTargets,
  dragging = false,
  dropPosition,
  onRowPointerDown,
  shouldSuppressClick,
  onSelectClick,
  onNavigate,
  onMove,
  onUnplace,
  onBulkUnplace,
  onClearSelection,
  worksIn,
  threadDisplay,
  showRowMetadata = true,
  provider,
  branch,
  nested,
  reserveBranchToggle,
}: ThreadRowProps) {
  const lang = useLanguage();
  const commands = useThreadCommands();
  const compact = useIsCompactViewport();
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [renameError, setRenameError] = useState("");
  const [saving, setSaving] = useState(false);
  const renamePending = useRef(false);
  const cancelled = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isBulk = Boolean(selected && bulkTargets && bulkTargets.length >= 2);
  const dragThreadIds = useMemo(
    () => (isBulk ? bulkTargets!.map((item) => item.id) : undefined),
    [isBulk, bulkTargets],
  );
  const split = experimental_useSidebarThreadSplit(
    thread.id,
    dragThreadIds ? { dragThreadIds } : undefined,
  );
  const { hasUnsubmittedDraft } = hasRuntimeMember("useSidebarThreadDraft")
    ? useSidebarThreadDraft(thread.id)
    : { hasUnsubmittedDraft: false };
  const pluginRowStatus = hasRuntimeMember("useSidebarThreadRowStatus")
    ? useSidebarThreadRowStatus(thread.id)
    : null;
  const shortcut = hasRuntimeMember("useSidebarThreadShortcut")
    ? useSidebarThreadShortcut(thread.id)
    : null;

  const beginRename = () => {
    cancelled.current = false;
    setDraft(thread.title || thread.titleFallback || "");
    setRenameError("");
    setMenuOpen(false);
    setEditing(true);
  };

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const saveRename = async () => {
    if (cancelled.current || renamePending.current) return;
    const title = draft.trim();
    if (!title || title === thread.title) {
      setEditing(false);
      return;
    }
    renamePending.current = true;
    setSaving(true);
    try {
      await commands.rename(thread.id, title);
      setEditing(false);
    } catch (error) {
      setRenameError(errorText(error));
      inputRef.current?.focus();
    } finally {
      renamePending.current = false;
      setSaving(false);
    }
  };

  const singleInline = useMemo<PluginThreadActionsInlineItem[]>(() => {
    const items: PluginThreadActionsInlineItem[] = [
      {
        key: "project-folders/move-to-section",
        group: experimental_THREAD_ACTION_GROUPS.organize,
        action: {
          label: t("Переместить в подраздел…"),
          icon: "Folder",
          run: () => onMove([thread]),
        },
      },
    ];
    if (onUnplace) {
      items.push({
        key: "project-folders/unplace",
        group: experimental_THREAD_ACTION_GROUPS.organize,
        action: {
          label: t("Вернуть в рабочую папку"),
          icon: "FolderSync",
          run: () => {
            onUnplace();
          },
        },
      });
    }
    return items;
  }, [lang, onMove, onUnplace, thread]);

  const contextInline = useMemo<PluginThreadActionsInlineItem[]>(() => {
    if (!isBulk || !bulkTargets) return singleInline;
    const items: PluginThreadActionsInlineItem[] = [
      {
        key: "project-folders/move-to-section",
        group: experimental_THREAD_ACTION_GROUPS.organize,
        action: {
          label: t("Переместить выбранные в раздел…"),
          icon: "Folder",
          run: () => onMove(bulkTargets),
        },
      },
    ];
    if (onBulkUnplace) {
      items.push({
        key: "project-folders/unplace",
        group: experimental_THREAD_ACTION_GROUPS.organize,
        action: {
          label: t("Вернуть выбранные в рабочую папку"),
          icon: "FolderSync",
          run: () => {
            onBulkUnplace();
          },
        },
      });
    }
    if (onClearSelection) {
      items.push({
        key: "project-folders/clear-selection",
        group: experimental_THREAD_ACTION_GROUPS.state,
        action: {
          label: t("Снять выделение"),
          icon: "X",
          run: () => {
            onClearSelection();
          },
        },
      });
    }
    return items;
  }, [lang, isBulk, bulkTargets, singleInline, onMove, onBulkUnplace, onClearSelection]);

  const bulkThreadRefs = useMemo(
    () => (isBulk && bulkTargets ? bulkTargets.map((item) => ({ id: item.id })) : undefined),
    [isBulk, bulkTargets],
  );

  const handleCloseAutoFocus = (event: Event) => {
    if (editing) {
      event.preventDefault();
      inputRef.current?.focus();
    }
  };

  const status = threadStatus(thread);
  const queue = queuedStatus(thread);
  const statusIconMode = threadDisplay === "provider-status-icon";
  const classicStatus =
    threadDisplay !== "classic"
      ? null
      : thread.hasPendingInteraction || status === "waiting"
        ? "waiting"
        : status === "working"
          ? "working"
          : null;
  const classicLabel =
    classicStatus === null
      ? undefined
      : thread.indicatorLabel &&
          statusForIndicator(thread.indicator) === classicStatus
        ? thread.indicatorLabel
        : t(statusLabels[classicStatus]);
  const statusLabel =
    status === "inactive"
      ? undefined
      : thread.indicatorLabel &&
          statusForIndicator(thread.indicator) === status
        ? thread.indicatorLabel
        : t(statusLabels[status]);

  return (
    <LocalizedThreadActionsContextMenu
      thread={{ id: thread.id }}
      experimental_bulkThreads={bulkThreadRefs}
      inline={contextInline}
      requestRename={beginRename}
      disabled={editing}
      dragging={dragging}
      onOpenChange={(open) => {
        setMenuOpen(open);
        if (open) {
          pfDebug("row-menu", "open", { threadId: thread.id, bulk: isBulk });
        }
      }}
      onCloseAutoFocus={handleCloseAutoFocus}
      onEscapeKeyDown={() => {
        onClearSelection?.();
      }}
    >
      <div
        className={
          "pf-thread" +
          (active === thread.id ? " pf-active" : "") +
          (selected ? " pf-selected" : "") +
          (flagged ? " pf-flagged" : "")
        }
        data-pf-selected={selected ? "true" : undefined}
        data-pf-thread-id={thread.id}
        data-pf-position={dropPosition}
        aria-selected={selected ? true : undefined}
        onPointerDown={(event) => {
          if (editing) return;
          split.splitProps.onPointerDown?.(event);
          onRowPointerDown?.(event, thread);
        }}
      >
        {branch ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="pf-branch-toggle"
            aria-expanded={branch.expanded}
            aria-label={`${
              branch.expanded ? t("Свернуть ветку") : t("Развернуть ветку")
            }: ${thread.title || thread.titleFallback || ""}`}
            onClick={branch.onToggle}
          >
            <Icon name={branch.expanded ? "ChevronDown" : "ChevronRight"} />
          </Button>
        ) : (
          reserveBranchToggle && (
            <span className="pf-branch-toggle" aria-hidden="true" />
          )
        )}
        {editing ? (
          <Input
            ref={inputRef}
            className="pf-thread-rename"
            aria-label={t("Переименовать")}
            value={draft}
            disabled={saving}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => void saveRename()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void saveRename();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                cancelled.current = true;
                setEditing(false);
              }
            }}
          />
        ) : (
          <a
            href={"#" + thread.id}
            draggable={false}
            data-sidebar-thread-shortcut-target=""
            data-sidebar-thread-id={thread.id}
            aria-keyshortcuts={shortcut?.ariaKeyshortcuts}
            onClick={(e) => {
              e.preventDefault();
              if (shouldSuppressClick?.()) return;
              const shift = e.shiftKey;
              const mod = e.metaKey || e.ctrlKey;
              if (shift) {
                onSelectClick(thread, e);
                return;
              }
              if (mod) {
                commands.open(thread.id, { split: true });
                onNavigate();
                return;
              }
              onSelectClick(thread, e);
              commands.open(thread.id, { split: false });
              onNavigate();
            }}
            className={
              [nested && "pf-nested-link", branch?.summary && "pf-branch-link"]
                .filter(Boolean)
                .join(" ") || undefined
            }
            data-extras={
              branch?.summary
                ? Number(
                    threadDisplay === "provider-status" &&
                      !compact &&
                      status !== "inactive",
                  ) + Number(!!worksIn)
                : undefined
            }
            title={statusIconMode ? undefined : (thread.indicatorLabel ?? undefined)}
          >
            <span className="pf-thread-main">
              {classicStatus && (
                <span
                  className={
                    classicStatus === "working"
                      ? "pf-status pf-state-working"
                      : "pf-status"
                  }
                  role="img"
                  aria-label={classicLabel}
                  title={classicLabel}
                >
                  {classicStatus === "waiting" ? (
                    "◉"
                  ) : (
                    <Icon
                      name="Spinner"
                      className="pf-status-spinner"
                      aria-hidden="true"
                    />
                  )}
                </span>
              )}
              {threadDisplay !== "classic" && (
                <span
                  className={
                    threadDisplay === "provider-status" && status !== "inactive"
                      ? "pf-provider pf-provider-ringed"
                      : "pf-provider"
                  }
                  data-provider-id={thread.providerId}
                  title={provider?.displayName ?? thread.providerId}
                  aria-label={provider?.displayName ?? thread.providerId}
                >
                  <ProviderIcon
                    providerKind="agent"
                    provider={provider ?? { id: thread.providerId }}
                    className="pf-provider-icon"
                  />
                  {threadDisplay === "provider-status" &&
                    status !== "inactive" && (
                      <span
                        className={`pf-provider-status-ring pf-state-${status}`}
                        role="img"
                        aria-label={statusLabel}
                        title={statusLabel}
                      />
                    )}
                </span>
              )}
              {thread.isPinned && <Icon name="Pin" />}
              <span
                onDoubleClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  beginRename();
                }}
                className={
                  "pf-thread-title" + (thread.isUnread ? " pf-unread" : "")
                }
              >
                {typeof thread.displayTitle === "string" &&
                hasRuntimeMember("ThreadTitle") ? (
                  <ThreadTitle threadId={thread.id} />
                ) : (
                  thread.title || thread.titleFallback
                )}
              </span>
              {branch?.summary && !statusIconMode && (
                <>
                  {branch.summary.unread && (
                    <>
                      <span
                        className="pf-thread-state pf-branch-sign pf-state-unread"
                        title={t("Есть непрочитанное")}
                      >
                        {t("Есть непрочитанное")}
                      </span>
                      <span
                        className="pf-branch-flag pf-state-unread"
                        role="img"
                        aria-label={t("Есть непрочитанное")}
                        title={t("Есть непрочитанное")}
                      />
                    </>
                  )}
                  {(branch.summary.busy || branch.summary.attention) && (
                    <>
                      <span
                        className={`pf-thread-state pf-branch-sign pf-state-${branch.summary.attention ?? "working"}`}
                        title={t(
                          statusLabels[branch.summary.attention ?? "working"],
                        )}
                      >
                        {t(statusLabels[branch.summary.attention ?? "working"])}
                      </span>
                      <span
                        className={`pf-branch-flag pf-branch-busy pf-state-${branch.summary.attention ?? "working"}`}
                        role="img"
                        aria-label={t(
                          statusLabels[branch.summary.attention ?? "working"],
                        )}
                        title={t(
                          statusLabels[branch.summary.attention ?? "working"],
                        )}
                      />
                    </>
                  )}
                </>
              )}
              {branch?.summary && (
                <span
                  className="pf-branch-count"
                  role="img"
                  aria-label={`${t("Скрытых вложенных чатов")}: ${branch.summary.count}`}
                  title={`${t("Скрытых вложенных чатов")}: ${branch.summary.count}`}
                >
                  {branch.summary.count}
                </span>
              )}
              {threadDisplay === "provider-status" &&
                !compact &&
                status !== "inactive" && (
                  <span
                    className={`pf-thread-state pf-thread-own-state pf-state-${status}`}
                    title={thread.indicatorLabel ?? t(statusLabels[status])}
                  >
                    {t(statusLabels[status])}
                  </span>
                )}
              {worksIn && (
                <span className="pf-host-badge" title={worksIn.path}>
                  {worksIn.label}
                </span>
              )}
              {queue && <QueueGlyph status={queue} />}
              {flagged && (
                <span
                  className="pf-flag-mark"
                  role="img"
                  aria-label={t("Флажок: вернуться к этому")}
                  title={t("Флажок: вернуться к этому")}
                >
                  <Icon
                    name={THREAD_FLAG_ICON}
                    className="pf-flag-icon"
                    aria-hidden="true"
                  />
                </span>
              )}
              {pluginRowStatus ? (
                <span
                  className={`pf-plugin-row-status pf-tone-${pluginRowStatus.tone ?? "default"}`}
                  role="img"
                  aria-label={pluginRowStatus.label}
                  title={pluginRowStatus.label}
                >
                  <Icon
                    name={pluginRowStatus.icon}
                    className="pf-plugin-row-status-icon"
                  />
                </span>
              ) : (
                hasUnsubmittedDraft && (
                  <span
                    className="pf-draft-dot"
                    role="img"
                    aria-label={t("Неотправленный черновик")}
                    title={t("Неотправленный черновик")}
                  >
                    <Icon name="Edit" className="pf-draft-icon" />
                  </span>
                )
              )}
              {split.layout && <SplitMiniMap panes={split.layout.panes} />}
              {shortcut && (
                <kbd className="pf-shortcut-pill" aria-hidden="true">
                  {shortcut.label}
                </kbd>
              )}
            </span>
            {showRowMetadata &&
              hasRuntimeMember("experimental_ThreadRowMetadata") && (
                <span className="pf-thread-meta">
                  <ThreadRowMetadata thread={thread} />
                </span>
              )}
          </a>
        )}
        {renameError && (
          <span role="alert" className="text-destructive text-xs">
            {renameError}
          </span>
        )}
        <div
          className="pf-thread-trailing"
          data-indicator-mode={statusIconMode || undefined}
          data-compact={compact || undefined}
          data-menu-open={menuOpen || undefined}
        >
          {statusIconMode && !editing && (
            <ThreadStatusIcon
              thread={thread}
              ownStatus={status}
              branch={branch}
            />
          )}
          {(!compact || active === thread.id) && (
            <LocalizedThreadActionsMenu
              thread={{ id: thread.id }}
              inline={singleInline}
              requestRename={beginRename}
              align="end"
              onOpenChange={(open) => {
                setMenuOpen(open);
                if (open) {
                  pfDebug("row-menu", "open", {
                    threadId: thread.id,
                    bulk: false,
                  });
                }
              }}
              onCloseAutoFocus={handleCloseAutoFocus}
              trigger={(triggerProps) => (
                <button
                  type="button"
                  {...triggerProps}
                  className={
                    triggerProps.className
                      ? `${triggerProps.className} pf-icon pf-thread-menu-trigger`
                      : "pf-icon pf-thread-menu-trigger"
                  }
                  aria-label={t("Действия чата")}
                >
                  <Icon name="MoreHorizontal" />
                </button>
              )}
            />
          )}
        </div>
      </div>
    </LocalizedThreadActionsContextMenu>
  );
}
