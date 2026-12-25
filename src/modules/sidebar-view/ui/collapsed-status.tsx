import { Icon } from "../../../../components/ui/icon";
import { t } from "../../../../i18n";
import {
  QueueGlyph,
  THREAD_FLAG_ICON,
  ThreadStatusGlyph,
} from "../../chat-list";
import {
  COLLAPSED_STATUS_LABELS,
  MAX_COLLAPSED_STATUS_SLOTS,
  partitionCollapsedStatuses,
  type CollapsedStatusSummary,
} from "../models/collapsed-status";

export function CollapsedStatus({
  statuses,
  maxSlots = MAX_COLLAPSED_STATUS_SLOTS,
}: {
  statuses?: CollapsedStatusSummary;
  maxSlots?: number;
}) {
  const { active, visible, overflowCount } = partitionCollapsedStatuses(
    statuses,
    maxSlots,
  );
  if (active.length === 0) return null;
  const label = active
    .map((status) => t(COLLAPSED_STATUS_LABELS[status]))
    .join(" · ");

  return (
    <span
      className="pf-collapsed-status"
      role="img"
      aria-label={label}
      title={label}
    >
      {visible.map((status) => (
        <span
          key={status}
          className="pf-thread-trailing-status"
          data-status-icon={status}
        >
          {status === "queued-failed" || status === "queued-waiting" ? (
            <QueueGlyph status={status} decorative />
          ) : status === "flag" ? (
            <span className="pf-flag-mark">
              <Icon
                name={THREAD_FLAG_ICON}
                className="pf-flag-icon"
                aria-hidden="true"
              />
            </span>
          ) : status === "draft" ? (
            <Icon name="Edit" className="pf-draft-icon" aria-hidden="true" />
          ) : (
            <ThreadStatusGlyph status={status} />
          )}
        </span>
      ))}
      {overflowCount > 0 && (
        <span
          className="pf-collapsed-status-overflow"
          data-status-overflow={overflowCount}
          aria-hidden="true"
        >
          +{overflowCount}
        </span>
      )}
    </span>
  );
}
