import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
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
