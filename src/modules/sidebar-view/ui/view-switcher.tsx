import { useRef } from "react";
import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
import type { StatusFilter } from "../models/status-filter";
import type { SidebarViewMode } from "../models/section-visibility";

export interface SidebarViewSwitcherProps {
  mode: SidebarViewMode;
  compact: boolean;
  onChange: (mode: SidebarViewMode) => void;
}

const MODES: readonly {
  id: SidebarViewMode;
  icon: "Folder" | "Laptop" | "MessageSquare";
  labelKey: "Дерево" | "Машины" | "Чаты";
}[] = [
  { id: "tree", icon: "Folder", labelKey: "Дерево" },
  { id: "machines", icon: "Laptop", labelKey: "Машины" },
  { id: "chats", icon: "MessageSquare", labelKey: "Чаты" },
];

export function SidebarViewSwitcher({
  mode,
  compact,
  onChange,
}: SidebarViewSwitcherProps) {
  return (
    <div
      className="pf-view-switcher"
      role="group"
      aria-label={t("Вид списка")}
    >
      {MODES.map((item) => {
        const active = mode === item.id;
        const label = t(item.labelKey);
        return (
          <button
            key={item.id}
            type="button"
            className={
              "pf-view-switcher-btn" + (active ? " pf-view-switcher-active" : "")
            }
            aria-pressed={active}
            aria-label={compact ? label : undefined}
            title={label}
            onClick={() => {
              if (!active) onChange(item.id);
            }}
          >
            <Icon name={item.icon} aria-hidden="true" />
            {!compact && (
              <span className="pf-view-switcher-label">{label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function SidebarStatusFilter({
  filter,
  compact,
  onChange,
}: {
  filter: StatusFilter;
  compact: boolean;
  onChange: (next: StatusFilter) => void;
}) {
  const options = [
    { id: "working", icon: "Zap", label: t("В процессе") },
    { id: "unread", icon: "Mail", label: t("Непрочитанные") },
  ] as const;
  return (
    <div
      className="pf-view-switcher pf-status-filter"
      role="group"
      aria-label={t("Фильтр по статусу")}
    >
      {options.map(({ id, icon, label }) => (
        <button
          key={id}
          type="button"
          className="pf-view-switcher-btn"
          aria-pressed={filter[id]}
          aria-label={label}
          title={label}
          onClick={() => onChange({ ...filter, [id]: !filter[id] })}
        >
          <Icon name={filter[id] && !compact ? "Check" : icon} aria-hidden="true" />
          {!compact && <span className="pf-view-switcher-label">{label}</span>}
        </button>
      ))}
    </div>
  );
}

export function SidebarTitleSearch({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const label = t("Поиск по названию");
  return (
    <div className="pf-title-search">
      <Icon name="Search" aria-hidden="true" />
      <input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            onChange("");
          }
        }}
      />
      {value && (
        <button
          type="button"
          aria-label={t("Очистить поиск")}
          title={t("Очистить поиск")}
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <Icon name="X" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
