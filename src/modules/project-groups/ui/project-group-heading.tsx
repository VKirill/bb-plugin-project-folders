import { useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../../components/ui/dropdown-menu";
import { Icon } from "../../../../components/ui/icon";
import { t, useLanguage } from "../../../../i18n";
import type { FolderNotificationChoice } from "../../../../preferences";
import { Glyph, rowDecoration } from "../../machine-appearance/ui/glyph";
import type { ResolvedFolderNotification } from "../../notifications/models/cascade";
import {
  FolderMutedBadge,
  FolderNotificationsMenu,
} from "../../notifications/ui/folder-notifications-menu";
import type { ProjectGroupLook } from "../models/grouping";

export interface ProjectGroupHeadingProps {
  readonly name: string;
  readonly closed: boolean;
  readonly unread?: boolean;
  readonly statusIcons?: React.ReactNode;
  readonly hidden?: boolean;
  readonly count?: number;
  readonly look: ProjectGroupLook;
  readonly highlighted?: boolean;
  readonly notifications?: {
    readonly resolved: ResolvedFolderNotification;
    readonly busy: boolean;
    readonly onSelect: (level: FolderNotificationChoice) => void;
  };
  readonly onToggle: () => void;
  readonly onCreateGroup?: () => void;
  readonly onRename: () => void;
  readonly onStyle: () => void;
  readonly onToggleHidden: () => void;
  readonly onMoveUp?: () => void;
  readonly onMoveDown?: () => void;
  readonly canMoveUp?: boolean;
  readonly canMoveDown?: boolean;
  readonly onDelete: () => void;
  readonly onDragOver?: React.DragEventHandler<HTMLDivElement>;
  readonly onDragLeave?: React.DragEventHandler<HTMLDivElement>;
  readonly onDrop?: React.DragEventHandler<HTMLDivElement>;
  readonly dropKey?: string;
  readonly dropPosition?: "before" | "after" | "inside";
  readonly onPointerDown?: React.PointerEventHandler<HTMLDivElement>;
}

export function ProjectGroupHeading({
  name,
  closed,
  unread = false,
  statusIcons,
  hidden = false,
  count,
  look,
  highlighted = false,
  notifications,
  onToggle,
  onCreateGroup,
  onRename,
  onStyle,
  onToggleHidden,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
  onDelete,
  onDragOver,
  onDragLeave,
  onDrop,
  dropKey,
  dropPosition,
  onPointerDown,
}: ProjectGroupHeadingProps) {
  useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const row = rowDecoration(look);

  return (
    <div
      className={
        "pf-heading pf-project-group-heading" +
        row.className +
        (highlighted ? " pf-drop-target" : "")
      }
      style={row.style}
      data-pf-drop-key={dropKey}
      data-pf-position={dropPosition}
      onPointerDown={onPointerDown}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setMenuOpen(true);
      }}
    >
      <button
        type="button"
        className={
          "pf-label pf-project-group-label" + (unread ? " pf-unread" : "")
        }
        aria-expanded={!closed}
        onClick={onToggle}
      >
        <Icon
          className="pf-chevron"
          name={closed ? "ChevronRight" : "ChevronDown"}
          aria-hidden="true"
        />
        <Glyph {...look} fallback="Layers" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {typeof count === "number" && (
          <span className="pf-project-group-count">{count}</span>
        )}
        {notifications && <FolderMutedBadge resolved={notifications.resolved} />}
        {closed && statusIcons}
      </button>
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="pf-icon"
            aria-label={`${t("Группа проектов")}: ${name}`}
          >
            <Icon name="MoreHorizontal" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {onCreateGroup && (
            <DropdownMenuItem onSelect={onCreateGroup}>
              <Icon name="Layers" aria-hidden="true" />
              {t("Новая группа проектов")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={onRename}>
            <Icon name="Edit" aria-hidden="true" />
            {t("Переименовать")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onStyle}>
            <Icon name="Palette" aria-hidden="true" />
            {t("Оформление")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onToggleHidden}>
            <Icon name={hidden ? "Eye" : "EyeOff"} aria-hidden="true" />
            {hidden ? t("Показать в дереве") : t("Скрыть из дерева")}
          </DropdownMenuItem>
          {notifications && (
            <FolderNotificationsMenu
              resolved={notifications.resolved}
              busy={notifications.busy}
              onSelect={notifications.onSelect}
            />
          )}
          {(onMoveUp || onMoveDown) && (
            <>
              <DropdownMenuSeparator />
              {onMoveUp && (
                <DropdownMenuItem disabled={!canMoveUp} onSelect={onMoveUp}>
                  {t("Сдвинуть вверх")}
                </DropdownMenuItem>
              )}
              {onMoveDown && (
                <DropdownMenuItem disabled={!canMoveDown} onSelect={onMoveDown}>
                  {t("Сдвинуть вниз")}
                </DropdownMenuItem>
              )}
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onDelete}>
            <Icon name="Trash2" aria-hidden="true" />
            {t("Удалить группу")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
