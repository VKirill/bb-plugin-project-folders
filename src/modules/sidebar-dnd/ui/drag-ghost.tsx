import { experimental_threadDisplayTitle } from "@get-bb/plugin-sdk/app";
import { t } from "../../../../i18n";
import { dropReasonText } from "../models/drop-rules";
import type { ActivePointerDrag } from "./use-pointer-drag";

export function DragGhost({ drag }: { drag: ActivePointerDrag | null }) {
  if (!drag || drag.outsideSidebar) return null;
  const count = drag.threads.length;
  const label =
    count === 1
      ? experimental_threadDisplayTitle(drag.threads[0]!)
      : t("Выбрано чатов: {n}").replace("{n}", String(count));
  const reason = drag.evaluation
    ? dropReasonText(drag.evaluation.reasonCode)
    : null;
  const refused = drag.evaluation?.status === "none";

  return (
    <div
      className={"pf-drag-ghost" + (refused ? " pf-drag-ghost-refused" : "")}
      style={{ left: drag.x + 12, top: drag.y + 12 }}
      aria-hidden="true"
    >
      <span className="pf-drag-ghost-label">{label}</span>
      {reason && <span className="pf-drag-ghost-reason">{reason}</span>}
    </div>
  );
}
