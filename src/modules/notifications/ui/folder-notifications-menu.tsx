import {
  experimental_useThreadActionRegistrations,
} from "@get-bb/plugin-sdk/app";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "../../../../components/ui/dropdown-menu";
import { Icon } from "../../../../components/ui/icon";
import { t, useLanguage } from "../../../../i18n";
import type {
  FolderNotificationChoice,
  NotificationLevel,
} from "../../../../preferences";
import { hasRuntimeMember } from "../../../shared/ui/runtime";
import type { ResolvedFolderNotification } from "../models/cascade";

const PUSH_NOTIFICATIONS_PLUGIN_ID = "push-notifications";

const LEVEL_ICONS: Record<NotificationLevel, string> = {
  all: "push-notifications/ringing",
  "input-only": "BellDot",
  muted: "push-notifications/off",
};

function notificationLevelLabel(level: NotificationLevel): string {
  switch (level) {
    case "all":
      return t("Все события");
    case "input-only":
      return t("Только если нужен ответ");
    case "muted":
      return t("Без звука");
  }
}

/**
 * True while BB's built-in `push-notifications` plugin is active in this window.
 * Keeps hierarchical notification controls hidden for users who disabled it.
 */
export function usePushNotificationsAvailable(): boolean {
  if (!hasRuntimeMember("experimental_useThreadActionRegistrations")) {
    return false;
  }
  const registrations = experimental_useThreadActionRegistrations();
  return registrations.some(
    (registration) => registration.pluginId === PUSH_NOTIFICATIONS_PLUGIN_ID,
  );
}

export interface FolderNotificationsMenuProps {
  readonly resolved: ResolvedFolderNotification;
  readonly busy?: boolean;
  readonly onSelect: (level: FolderNotificationChoice) => void;
}

/**
 * Portaled «Notifications >» submenu for a project, section, or group menu.
 * Sets an explicit notification level or resets to inherit from above.
 */
export function FolderNotificationsMenu({
  resolved,
  busy = false,
  onSelect,
}: FolderNotificationsMenuProps) {
  useLanguage();
  const icon =
    resolved.effective !== null ? LEVEL_ICONS[resolved.effective] : "BellDot";
  const inheritLabel =
    resolved.inheritedFrom !== null
      ? t("Как выше ({mode})").replace(
          "{mode}",
          notificationLevelLabel(resolved.inheritedFrom),
        )
      : t("Как по умолчанию");

  const options: readonly {
    readonly id: FolderNotificationChoice;
    readonly label: string;
  }[] = [
    { id: "inherit", label: inheritLabel },
    { id: "all", label: t("Все события") },
    { id: "input-only", label: t("Только если нужен ответ") },
    { id: "muted", label: t("Без звука") },
  ];

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={busy}>
        <Icon name={icon} fallback="BellDot" className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">
          {t("Уведомления")}
          {resolved.effective !== null && (
            <span className="sr-only">
              , {notificationLevelLabel(resolved.effective)}
            </span>
          )}
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="min-w-44">
        {options.map((option) => {
          const selected = resolved.own === option.id;
          return (
            <DropdownMenuItem
              key={option.id}
              aria-current={selected ? "true" : undefined}
              className="flex items-center justify-between gap-3"
              disabled={busy}
              onSelect={() => onSelect(option.id)}
            >
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {selected ? (
                <Icon name="Check" className="ml-auto size-4 shrink-0" aria-hidden="true" />
              ) : null}
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuSeparator />
        <div className="max-w-56 px-2 py-1 text-xs text-muted-foreground">
          {t(
            "Применяется ко всем чатам и разделам ниже; ручные настройки сохраняются.",
          )}
        </div>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/**
 * Subtle muted-bell indicator rendered beside a silenced project, section, or
 * group title in the sidebar tree.
 */
export function FolderMutedBadge({
  resolved,
}: {
  readonly resolved: ResolvedFolderNotification;
}) {
  useLanguage();
  if (resolved.effective !== "muted") return null;
  const label =
    resolved.source === "ancestor"
      ? t("Уведомления отключены (унаследовано)")
      : t("Уведомления отключены");
  return (
    <span
      className="pf-muted-badge"
      data-pf-muted-source={resolved.source}
      role="img"
      aria-label={label}
      title={label}
    >
      <Icon
        name="push-notifications/off"
        fallback="BellOff"
        className="pf-muted-icon"
        aria-hidden="true"
      />
    </span>
  );
}
