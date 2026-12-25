import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
import {
  queueLabels,
  queuedStatus,
  type QueuedStatus,
} from "../models/queued-status";

export { queueLabels, queuedStatus, type QueuedStatus };

export function QueueGlyph({
  status,
  decorative = false,
}: {
  status: QueuedStatus;
  decorative?: boolean;
}) {
  const failed = status === "queued-failed";
  const label = t(queueLabels[status]);
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? "true" : undefined}
      title={decorative ? undefined : label}
      className="pf-draft-dot"
    >
      <Icon
        name={failed ? "AlertTriangle" : "Clock"}
        className={failed ? "pf-draft-icon pf-state-failed" : "pf-draft-icon"}
        aria-hidden="true"
      />
    </span>
  );
}
