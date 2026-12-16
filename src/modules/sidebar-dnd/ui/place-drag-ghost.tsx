import { t } from "../../../../i18n";
import type { ActivePlaceDrag } from "./use-place-drag";

export function PlaceDragGhost({ drag }: { drag: ActivePlaceDrag | null }) {
  if (!drag) return null;
  const prefix = drag.item.root ? "@project" : "@section";
  const hint = drag.overComposer
    ? t("Вставить в чат")
    : t("Перетащите в поле ввода чата");

  return (
    <div
      className={
        "pf-drag-ghost" + (drag.overComposer ? " pf-drag-ghost-ready" : "")
      }
      style={{ left: drag.x + 12, top: drag.y + 12 }}
      aria-hidden="true"
    >
      <span className="pf-drag-ghost-label">
        {prefix} · {drag.item.label}
      </span>
      <span className="pf-drag-ghost-reason">{hint}</span>
    </div>
  );
}
