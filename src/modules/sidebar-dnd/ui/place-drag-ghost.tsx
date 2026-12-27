import { t } from "../../../../i18n";
import type { ActivePlaceDrag } from "./use-place-drag";

export function PlaceDragGhost({ drag }: { drag: ActivePlaceDrag | null }) {
  if (!drag) return null;
  const { item, composerHit, placement } = drag;
  const prefix =
    "projectGroupId" in item
      ? t("Группа проектов")
      : item.root
        ? "@project"
        : "@section";
  const hint = composerHit
    ? t("Вставить в чат")
    : placement?.position === "inside"
      ? placement.kind !== "section"
        ? (
            placement.kind === "project"
              ? placement.groupId
              : placement.parentId
          )
          ? t("Переместить в группу проектов")
          : t("Без группы (верхний уровень)")
        : t("Переместить в раздел")
      : placement
        ? t("Ручной порядок")
        : drag.outsideSidebar && "folder" in item
          ? t("Перетащите в поле ввода чата")
          : null;

  return (
    <div
      className={
        "pf-drag-ghost" +
        (composerHit || placement ? " pf-drag-ghost-ready" : "")
      }
      style={{ left: drag.x + 12, top: drag.y + 12 }}
      aria-hidden="true"
    >
      <span className="pf-drag-ghost-label">
        {prefix} · {drag.item.label}
      </span>
      {hint && <span className="pf-drag-ghost-reason">{hint}</span>}
    </div>
  );
}
