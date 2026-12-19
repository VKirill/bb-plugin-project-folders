import type { RefObject } from "react";
import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";

export function SidebarSearchInput({
  value,
  inputRef,
  onChange,
  onClear,
}: {
  value: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
  onClear: () => void;
}) {
  return (
    <div className="pf-search-wrap">
      <Icon name="Search" className="pf-search-icon" />
      <input
        ref={inputRef}
        type="text"
        className="pf-search-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
        }}
        placeholder={t("Поиск разделов и чатов…")}
        aria-label={t("Поиск разделов и чатов…")}
      />
      {value && (
        <button
          type="button"
          className="pf-search-clear"
          title={t("Очистить поиск")}
          aria-label={t("Очистить поиск")}
          onClick={() => {
            onClear();
            inputRef.current?.focus();
          }}
        >
          <Icon name="X" />
        </button>
      )}
    </div>
  );
}

export function SidebarBulkCollapseButton({
  canCollapseAll,
  hasSnapshot,
  disabled,
  onClick,
}: {
  canCollapseAll: boolean;
  hasSnapshot: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const label = canCollapseAll
    ? t("Свернуть всё")
    : hasSnapshot
      ? t("Развернуть как было")
      : t("Развернуть всё");
  return (
    <button
      type="button"
      className="pf-icon pf-bulk-toggle"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={canCollapseAll ? "ChevronsUp" : "ChevronsDown"} />
    </button>
  );
}

export function SidebarStatusChips({
  unreadTotal,
  busyTotal,
  pinnedTotal,
  unreadSelected,
  workingSelected,
  pinnedSelected,
  onToggleUnread,
  onToggleBusy,
  onTogglePinned,
}: {
  unreadTotal: number;
  busyTotal: number;
  pinnedTotal: number;
  unreadSelected: boolean;
  workingSelected: boolean;
  pinnedSelected: boolean;
  onToggleUnread: () => void;
  onToggleBusy: () => void;
  onTogglePinned: () => void;
}) {
  if (unreadTotal <= 0 && busyTotal <= 0 && pinnedTotal <= 0) return null;
  return (
    <div
      className="pf-filter-chips"
      role="group"
      aria-label={t("Фильтры чатов")}
    >
      {unreadTotal > 0 && (
        <button
          type="button"
          className="pf-chip pf-chip-unread"
          aria-pressed={unreadSelected}
          onClick={onToggleUnread}
        >
          <span className="pf-chip-dot pf-state-unread" aria-hidden="true" />
          <span>{t("Непрочитанные")}</span>
          <span className="pf-chip-count">{unreadTotal}</span>
        </button>
      )}
      {busyTotal > 0 && (
        <button
          type="button"
          className="pf-chip pf-chip-working"
          aria-pressed={workingSelected}
          onClick={onToggleBusy}
        >
          <span className="pf-chip-dot pf-state-working" aria-hidden="true" />
          <span>{t("В работе")}</span>
          <span className="pf-chip-count">{busyTotal}</span>
        </button>
      )}
      {pinnedTotal > 0 && (
        <button
          type="button"
          className="pf-chip pf-chip-pinned"
          aria-pressed={pinnedSelected}
          onClick={onTogglePinned}
        >
          <Icon name="Pin" className="pf-chip-pin" aria-hidden="true" />
          <span>{t("Закреплённые")}</span>
          <span className="pf-chip-count">{pinnedTotal}</span>
        </button>
      )}
    </div>
  );
}

export function SidebarEmptyFilter({ onReset }: { onReset: () => void }) {
  return (
    <div className="pf-empty-search">
      <span>{t("Ничего не нашлось")}</span>
      <button type="button" onClick={onReset}>
        {t("Сбросить")}
      </button>
    </div>
  );
}
