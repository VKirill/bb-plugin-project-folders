import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
import { clearSidebarNotice, useSidebarNotice } from "./notice-store";

export function SidebarNotice() {
  const notice = useSidebarNotice();
  if (!notice) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pf-move-notice pf-sidebar-notice"
    >
      <span>{notice.text}</span>
      <button
        type="button"
        aria-label={t("Отмена")}
        onClick={clearSidebarNotice}
      >
        <Icon name="X" />
      </button>
    </div>
  );
}
