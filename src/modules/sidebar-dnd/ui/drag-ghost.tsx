import { experimental_threadDisplayTitle } from "@get-bb/plugin-sdk/app";
import { t } from "../../../../i18n";
import type { ActivePointerDrag } from "./use-pointer-drag";

export function DragGhost({ drag }: { drag: ActivePointerDrag | null }) {
  if (!drag || drag.outsideSidebar) return null;
  const count = drag.threads.length;
  const label =
    count === 1
      ? experimental_threadDisplayTitle(drag.threads[0]!)
      : t("Выбрано чатов: {n}").replace("{n}", String(count));
  const destination = drag.destination;
  const reason =
    drag.refusal ??
    (drag.insertion && !drag.insertion.file.length
      ? t("Ручной порядок")
      : destination
        ? `${t("Только в дереве")} → ${"group" in destination ? destination.group.name : destination.folder.name}`
        : null);

  return (
    <div
      className={
        "pf-drag-ghost" +
        (drag.refusal
          ? " pf-drag-ghost-refused"
          : drag.insertion || destination
            ? " pf-drag-ghost-ready"
            : "")
      }
      style={{ left: drag.x + 12, top: drag.y + 12 }}
      aria-hidden="true"
    >
      <span className="pf-drag-ghost-label">{label}</span>
      {reason && <span className="pf-drag-ghost-reason">{reason}</span>}
    </div>
  );
}
